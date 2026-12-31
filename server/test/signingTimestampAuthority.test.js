'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const forge = require('node-forge');
const { PDFDocument } = require('pdf-lib');
const { createSignerCertificate } = require('../src/modules/audit/utils/pdfSignature');
const { loadKeyring } = require('../src/modules/audit/services/signingEvidenceKeys');
const { createReceipt, verifyReceipt } = require('../src/modules/audit/services/signingEvidenceProtocol');
const { verifyTrustedTimestamp } = require('../src/modules/audit/services/signingTimestampAuthority');
const { sha256 } = require('../src/modules/audit/utils/signingProtocol');
const { verifyCms } = require('../src/modules/audit/utils/cmsSignature');
const { signPdfBuffer, verifyPdfSignature } = require('../src/modules/audit/utils/pdfSignedDocument');

const openssl = process.env.AUDIT_OPENSSL_PATH || process.env.TEST_OPENSSL_PATH || 'openssl';
function run(directory, args) {
  execFileSync(openssl, args, { cwd: directory, stdio: 'pipe', timeout: 15_000,
    env: { ...process.env, OPENSSL_CONF: path.join(directory, 'openssl.cnf') } });
}
function write(directory, name, value) {
  const file = path.join(directory, name);
  fs.writeFileSync(file, value, { mode: 0o600 });
  return file;
}
function makeTimestampInfrastructure(directory) {
  write(directory, 'openssl.cnf', '[openssl_init]\n');
  write(directory, 'tsa-ext.cnf', [
    'basicConstraints=critical,CA:FALSE',
    'keyUsage=critical,digitalSignature',
    'extendedKeyUsage=critical,timeStamping'
  ].join('\n'));
  write(directory, 'tls-ext.cnf', [
    'basicConstraints=critical,CA:FALSE',
    'keyUsage=critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth',
    'subjectAltName=DNS:localhost,IP:127.0.0.1'
  ].join('\n'));
  run(directory, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'root.key',
    '-out', 'root.pem', '-days', '2', '-sha256', '-subj', '/CN=WHUSU TSA Test Root',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
  for (const name of ['tsa', 'tls']) {
    run(directory, ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', name + '.key',
      '-out', name + '.csr', '-subj', '/CN=' + (name === 'tls' ? 'localhost' : 'WHUSU Test TSA')]);
    run(directory, ['x509', '-req', '-in', name + '.csr', '-CA', 'root.pem', '-CAkey', 'root.key',
      '-CAcreateserial', '-out', name + '.pem', '-days', '2', '-sha256',
      '-extfile', name === 'tsa' ? 'tsa-ext.cnf' : 'tls-ext.cnf']);
  }
  const posix = value => value.replace(/\\/g, '/');
  write(directory, 'tsaserial', '01\n');
  const config = [
    '[tsa]',
    'default_tsa=tsa_config1',
    '[tsa_config1]',
    'dir=' + posix(directory),
    'serial=' + posix(path.join(directory, 'tsaserial')),
    'crypto_device=builtin',
    'signer_cert=' + posix(path.join(directory, 'tsa.pem')),
    'signer_key=' + posix(path.join(directory, 'tsa.key')),
    'signer_digest=sha256',
    'default_policy=1.2.3.4.1',
    'digests=sha256',
    'accuracy=secs:1',
    'ordering=yes',
    'tsa_name=yes',
    'ess_cert_id_chain=no',
    'ess_cert_id_alg=sha256'
  ].join('\n');
  return write(directory, 'tsa.cnf', config);
}

test('RFC 3161 可信时间戳随 CMS 保存，并验证签名值、TSA 证书和原始摘要', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-tsa-test-'));
  const tsaConfig = makeTimestampInfrastructure(directory);
  let requests = 0;
  const server = https.createServer({ key: fs.readFileSync(path.join(directory, 'tls.key')),
    cert: fs.readFileSync(path.join(directory, 'tls.pem')), ca: fs.readFileSync(path.join(directory, 'root.pem')) }, (request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      try {
        requests += 1;
        assert.equal(request.headers['content-type'], 'application/timestamp-query');
        const query = path.join(directory, 'request-' + requests + '.tsq');
        const reply = path.join(directory, 'reply-' + requests + '.tsr');
        fs.writeFileSync(query, Buffer.concat(chunks));
        run(directory, ['ts', '-reply', '-config', tsaConfig, '-queryfile', query, '-out', reply]);
        response.writeHead(200, { 'Content-Type': 'application/timestamp-reply' });
        response.end(fs.readFileSync(reply));
      } catch (error) {
        response.writeHead(500);
        response.end();
      }
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const rootPath = path.join(directory, 'root.pem');
    const signer = crypto.generateKeyPairSync('rsa', { modulusLength: 3072,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const signerCertificate = createSignerCertificate(forge.pki.privateKeyFromPem(signer.privateKey),
      forge.pki.publicKeyFromPem(signer.publicKey), 'Timestamp Signer', '', '测试组织');
    const certificatePath = write(directory, 'signer-cert.pem', signerCertificate);
    const privateKeyPath = write(directory, 'signer-key.pem', signer.privateKey);
    const keyringPath = path.join(directory, 'keyring.json');
    fs.writeFileSync(keyringPath, JSON.stringify({ activeVersion: 'v1', versions: { v1: {
      hmacKey: crypto.randomBytes(32).toString('base64'),
      encryptionKey: crypto.randomBytes(32).toString('base64'),
      certificatePath, privateKeyPath,
      timestampAuthority: { type: 'https-rfc3161-v1', url: `https://localhost:${server.address().port}/tsa`,
        rootPath, tlsCaPath: rootPath, timeoutMs: 3000 }
    } } }));
    const keyring = loadKeyring({ path: keyringPath });
    const options = { actor: { person_id: 'person-a', assignment_id: 'assignment-a', name: '签署人',
      student_id: '20990001' }, organizationId: 'org-a', organizationName: '测试组织',
      assignmentLabel: '测试岗位', action: 'sign', time: new Date().toISOString(), round: 1, step: 1,
      eventId: 'event-a', fileId: 'file-a', submissionId: 'submission-a',
      inputDigest: sha256('input'), outputDigest: sha256('output'), outputDigestType: 'file_sha256',
      materialsDigest: sha256('[]') };
    const receipt = await createReceipt(options, keyring);
    const cms = verifyCms(Buffer.from(receipt.cms, 'base64'), null);
    assert.equal(cms.ok, true);
    assert.equal(cms.timestampToken && cms.timestampToken.length > 100, true);
    assert.equal(cms.signatureBase64 && cms.signatureBase64.length > 100, true);
    const cmsPath = write(directory, 'timestamped.der', Buffer.from(receipt.cms, 'base64'));
    run(directory, ['cms', '-verify', '-inform', 'DER', '-in', cmsPath, '-noverify',
      '-out', path.join(directory, 'verified-content.bin')]);
    const row = { id: receipt.ref, key_version: receipt.keyVersion, certificate_fingerprint: receipt.fingerprint,
      identity_ciphertext: receipt.identityCiphertext, receipt_digest: receipt.receiptDigest,
      payload_json: receipt.payload, input_digest: options.inputDigest, output_digest: options.outputDigest,
      output_digest_type: options.outputDigestType, previous_digest: '', signed_at: options.time,
      action_type: options.action, org_id: options.organizationId, person_id: options.actor.person_id,
      assignment_id: options.actor.assignment_id, event_id: options.eventId, file_id: options.fileId,
      submission_id: options.submissionId };
    const verified = verifyReceipt(receipt.cms, row, keyring);
    assert.equal(verified.ok, true);
    const timestamp = await verifyTrustedTimestamp(verified.timestampToken,
      Buffer.from(verified.signatureBase64, 'base64'), keyring.active.identity.timestampAuthority);
    assert.equal(timestamp.status, 'passed', JSON.stringify(timestamp));
    assert.equal(requests, 1);
    const changed = await verifyTrustedTimestamp(verified.timestampToken, Buffer.from('changed'),
      keyring.active.identity.timestampAuthority);
    assert.equal(changed.status, 'failed');
    const document = await PDFDocument.create();
    document.addPage();
    const signedPdf = await signPdfBuffer(Buffer.from(await document.save()), keyring.active.identity, '');
    const pdfSignature = verifyPdfSignature(signedPdf);
    assert.equal(pdfSignature.valid, true);
    assert.equal(pdfSignature.signatures[0].timestampToken && pdfSignature.signatures[0].timestampToken.length > 100, true);
    const pdfTime = await verifyTrustedTimestamp(Buffer.from(pdfSignature.signatures[0].timestampToken, 'base64'),
      Buffer.from(pdfSignature.signatures[0].signatureBase64, 'base64'),
      keyring.active.identity.timestampAuthority);
    assert.equal(pdfTime.status, 'passed');
  } finally {
    await new Promise(resolve => server.close(resolve));
    for (const name of fs.readdirSync(directory)) {
      try { fs.unlinkSync(path.join(directory, name)); } catch (_) {}
    }
    fs.rmdirSync(directory);
  }
});
