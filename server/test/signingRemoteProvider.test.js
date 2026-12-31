'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const forge = require('node-forge');
const { createSignerCertificate } = require('../src/modules/audit/utils/pdfSignature');
const { loadKeyring, assertSigningReadiness } = require('../src/modules/audit/services/signingEvidenceKeys');
const { createReceipt, verifyReceipt } = require('../src/modules/audit/services/signingEvidenceProtocol');
const { sha256 } = require('../src/modules/audit/utils/signingProtocol');
const { signPdfBuffer, verifyPdfSignature } = require('../src/modules/audit/utils/pdfSignedDocument');
const { PDFDocument } = require('pdf-lib');

function rsaPair(bits = 2048) {
  return crypto.generateKeyPairSync('rsa', { modulusLength: bits,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' } });
}
function issueCertificate(commonName, keys, issuer, extensions) {
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = forge.pki.publicKeyFromPem(keys.publicKey);
  certificate.serialNumber = crypto.randomBytes(12).toString('hex');
  certificate.validity.notBefore = new Date(Date.now() - 60_000);
  certificate.validity.notAfter = new Date(Date.now() + 3600_000);
  certificate.setSubject([{ name: 'commonName', value: commonName }]);
  certificate.setIssuer([{ name: 'commonName', value: issuer ? issuer.commonName : commonName }]);
  certificate.setExtensions(extensions);
  certificate.sign(issuer ? forge.pki.privateKeyFromPem(issuer.keys.privateKey)
    : forge.pki.privateKeyFromPem(keys.privateKey), forge.md.sha256.create());
  return forge.pki.certificateToPem(certificate);
}
function tlsIdentity() {
  const caKeys = rsaPair();
  const ca = issueCertificate('WHUSU Test CA', caKeys, null, [
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' }
  ]);
  const issuer = { commonName: 'WHUSU Test CA', keys: caKeys };
  const serverKeys = rsaPair();
  const server = issueCertificate('localhost', serverKeys, issuer, [
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }] }
  ]);
  const clientKeys = rsaPair();
  const client = issueCertificate('WHUSU Test Client', clientKeys, issuer, [
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, critical: true },
    { name: 'extKeyUsage', clientAuth: true }
  ]);
  return { ca, server, serverKeys, client, clientKeys };
}

test('远程密码机签名器：单向发摘要、双向 TLS、证书固定并同时用于凭证与最终 PDF', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-remote-signer-'));
  const tls = tlsIdentity();
  const signerKeys = rsaPair(3072);
  const signerCertificate = createSignerCertificate(
    forge.pki.privateKeyFromPem(signerKeys.privateKey),
    forge.pki.publicKeyFromPem(signerKeys.publicKey),
    'Remote HSM Signer', '', 'WHUSU Test'
  );
  const signerFingerprint = sha256(new crypto.X509Certificate(signerCertificate).raw);
  let calls = 0;
  let invalidResponse = false;
  const write = (name, value) => {
    const file = path.join(directory, name);
    fs.writeFileSync(file, value, { mode: 0o600 });
    return file;
  };
  const caPath = write('ca.pem', tls.ca);
  const clientCertificatePath = write('client-cert.pem', tls.client);
  const clientPrivateKeyPath = write('client-key.pem', tls.clientKeys.privateKey);
  const certificatePath = write('signer-cert.pem', signerCertificate);
  const configPath = write('keyring.json', '{}');
  const server = https.createServer({ key: tls.serverKeys.privateKey, cert: tls.server,
    ca: tls.ca, requestCert: true, rejectUnauthorized: true, minVersion: 'TLSv1.2' }, (request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      calls += 1;
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      assert.equal(input.version, 1);
      assert.equal(input.algorithm, 'RSA-SHA256');
      assert.equal(input.purpose, 'cms-signed-attributes');
      assert.equal(calls, 1, '应用只提交摘要，不能重复发送签名请求');
      const digestInfo = Buffer.concat([
        Buffer.from('3031300d060960864801650304020105000420', 'hex'),
        Buffer.from(input.digest, 'base64')
      ]);
      const signature = crypto.privateEncrypt({ key: signerKeys.privateKey,
        padding: crypto.constants.RSA_PKCS1_PADDING }, digestInfo);
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ version: 1, keyVersion: 'v1', algorithm: 'RSA-SHA256',
        certificateFingerprint: invalidResponse ? '0'.repeat(64) : signerFingerprint,
        signature: signature.toString('base64') }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    const config = { activeVersion: 'v1', versions: { v1: {
      hmacKey: crypto.randomBytes(32).toString('base64'),
      encryptionKey: crypto.randomBytes(32).toString('base64'),
      certificatePath,
      externalSigner: { type: 'https-json-v1', url: `https://localhost:${port}/sign`,
        caPath, clientCertificatePath, clientPrivateKeyPath, certificateFingerprint: signerFingerprint,
        timeoutMs: 2000 }
    } } };
    fs.writeFileSync(configPath, JSON.stringify(config));
    const backupDirectory = path.join(directory, 'backup');
    fs.mkdirSync(backupDirectory, { mode: 0o700 });
    const copyProtected = name => {
      const target = path.join(backupDirectory, name);
      fs.writeFileSync(target, fs.readFileSync(path.join(directory, name)), { mode: 0o600 });
      return target;
    };
    const backupConfig = structuredClone(config);
    backupConfig.versions.v1.certificatePath = copyProtected('signer-cert.pem');
    backupConfig.versions.v1.externalSigner.caPath = copyProtected('ca.pem');
    backupConfig.versions.v1.externalSigner.clientCertificatePath = copyProtected('client-cert.pem');
    backupConfig.versions.v1.externalSigner.clientPrivateKeyPath = copyProtected('client-key.pem');
    const backupConfigPath = path.join(backupDirectory, 'keyring.json');
    fs.writeFileSync(backupConfigPath, JSON.stringify(backupConfig), { mode: 0o600 });
    process.env.AUDIT_EVIDENCE_KEYRING_PATH = configPath;
    process.env.AUDIT_EVIDENCE_BACKUP_KEYRING_PATH = backupConfigPath;
    process.env.AUDIT_REQUIRE_EXTERNAL_SIGNER = 'true';
    assert.equal(assertSigningReadiness().ready, true);
    process.env.AUDIT_REQUIRE_EXTERNAL_SIGNER = 'false';
    const keyring = loadKeyring({ path: configPath });
    assert.equal(keyring.active.identity.privateKeyPem, '');
    assert.equal(typeof keyring.active.identity.signerSign, 'function');
    const options = { actor: { person_id: 'person-a', assignment_id: 'assignment-a', name: '签署人',
      student_id: '20990001' },
      organizationId: 'org-a', organizationName: '测试组织', assignmentLabel: '测试岗位', action: 'sign',
      time: new Date().toISOString(), round: 1, step: 1, eventId: 'event-a', fileId: 'file-a',
      submissionId: 'submission-a', inputDigest: sha256('input'), outputDigest: sha256('output'),
      outputDigestType: 'file_sha256', materialsDigest: sha256('[]') };
    const receipt = await createReceipt(options, keyring);
    const row = { id: receipt.ref, key_version: receipt.keyVersion, certificate_fingerprint: receipt.fingerprint,
      identity_ciphertext: receipt.identityCiphertext, receipt_digest: receipt.receiptDigest,
      payload_json: receipt.payload, input_digest: options.inputDigest, output_digest: options.outputDigest,
      output_digest_type: options.outputDigestType, previous_digest: '', signed_at: options.time,
      action_type: options.action, org_id: options.organizationId, person_id: options.actor.person_id,
      assignment_id: options.actor.assignment_id, event_id: options.eventId, file_id: options.fileId,
      submission_id: options.submissionId };
    assert.equal(verifyReceipt(receipt.cms, row, keyring).ok, true);
    calls = 0;
    const document = await PDFDocument.create();
    document.addPage();
    const signed = await signPdfBuffer(Buffer.from(await document.save()), keyring.active.identity, '');
    assert.equal(calls, 1);
    assert.equal(verifyPdfSignature(signed).valid, true);

    calls = 0;
    invalidResponse = true;
    await assert.rejects(createReceipt(options, loadKeyring({ path: configPath })),
      /signing_provider_response_invalid/);
    assert.equal(calls, 1);
  } finally {
    delete process.env.AUDIT_REQUIRE_EXTERNAL_SIGNER;
    delete process.env.AUDIT_EVIDENCE_KEYRING_PATH;
    delete process.env.AUDIT_EVIDENCE_BACKUP_KEYRING_PATH;
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
