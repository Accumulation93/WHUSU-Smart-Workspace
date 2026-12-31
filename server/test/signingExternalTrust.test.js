'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { PDFDocument } = require('pdf-lib');
const { verifyExternalTrust } = require('../src/modules/audit/services/signingExternalTrust');
process.env.DB_USER = process.env.DB_USER || 'trust_test';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'trust_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const { verifyFile } = require('../src/modules/audit/services/signingVerification');
const { signPdfBuffer } = require('../src/modules/audit/utils/pdfSignedDocument');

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
function posix(value) { return value.replace(/\\/g, '/'); }

test('外部信任只接受指定根证书、文档签名用途和未吊销证书', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-external-trust-test-'));
  write(directory, 'openssl.cnf', '[openssl_init]\n');
  fs.mkdirSync(path.join(directory, 'newcerts'));
  write(directory, 'index.txt', '');
  write(directory, 'ca-serial', '1000\n');
  write(directory, 'crl-number', '01\n');
  let currentCrl = Buffer.alloc(0);
  const server = http.createServer((request, response) => {
    if (request.url !== '/document.crl') {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/pkix-crl',
      'Content-Length': currentCrl.length });
    response.end(currentCrl);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const ocspProbe = http.createServer();
  await new Promise(resolve => ocspProbe.listen(0, '127.0.0.1', resolve));
  const ocspPort = ocspProbe.address().port;
  await new Promise(resolve => ocspProbe.close(resolve));
  let ocspServer;
  const previous = {};
  const envNames = ['AUDIT_EXTERNAL_TRUST_ROOTS_PATH', 'AUDIT_EXTERNAL_TRUST_REVOCATION_MODE',
    'AUDIT_EXTERNAL_TRUST_ALLOWED_HOSTS'];
  for (const name of envNames) previous[name] = process.env[name];
  try {
    run(directory, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'root.key',
      '-out', 'root.pem', '-days', '2', '-sha256', '-subj', '/CN=WHUSU External Trust Test Root',
      '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
    const caConfig = [
      '[ca]', 'default_ca=CA_default', '[CA_default]',
      'dir=' + posix(directory), 'database=' + posix(path.join(directory, 'index.txt')),
      'new_certs_dir=' + posix(path.join(directory, 'newcerts')),
      'certificate=' + posix(path.join(directory, 'root.pem')),
      'private_key=' + posix(path.join(directory, 'root.key')),
      'serial=' + posix(path.join(directory, 'ca-serial')),
      'crlnumber=' + posix(path.join(directory, 'crl-number')),
      'default_md=sha256', 'default_days=2', 'default_crl_days=1',
      'policy=policy_any', 'unique_subject=no',
      '[policy_any]', 'commonName=supplied',
      '[leaf_ext]', 'basicConstraints=critical,CA:FALSE',
      'keyUsage=critical,digitalSignature,nonRepudiation',
      'extendedKeyUsage=1.3.6.1.5.5.7.3.36',
      'authorityInfoAccess=OCSP;URI:http://localhost:' + ocspPort,
      'crlDistributionPoints=URI:http://localhost:' + port + '/document.crl',
      '[crl_ext]', 'authorityKeyIdentifier=keyid:always'
    ].join('\n');
    write(directory, 'ca.cnf', caConfig);
    run(directory, ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'leaf.key',
      '-out', 'leaf.csr', '-subj', '/CN=WHUSU Document Signer']);
    run(directory, ['ca', '-batch', '-config', 'ca.cnf', '-in', 'leaf.csr', '-out', 'leaf.pem',
      '-extensions', 'leaf_ext']);
    run(directory, ['ca', '-gencrl', '-config', 'ca.cnf', '-out', 'crl.pem']);
    run(directory, ['crl', '-in', 'crl.pem', '-outform', 'DER', '-out', 'crl.der']);
    currentCrl = fs.readFileSync(path.join(directory, 'crl.der'));
    process.env.AUDIT_EXTERNAL_TRUST_ROOTS_PATH = path.join(directory, 'root.pem');
    process.env.AUDIT_EXTERNAL_TRUST_REVOCATION_MODE = 'crl';
    process.env.AUDIT_EXTERNAL_TRUST_ALLOWED_HOSTS = 'localhost';
    const leaf = fs.readFileSync(path.join(directory, 'leaf.pem'), 'utf8');
    const passed = await verifyExternalTrust(leaf, [leaf]);
    assert.equal(passed.status, 'passed', JSON.stringify(passed));
    const document = await PDFDocument.create();
    document.addPage();
    const signed = await signPdfBuffer(Buffer.from(await document.save()),
      fs.readFileSync(path.join(directory, 'leaf.key'), 'utf8'), leaf);
    const verified = await verifyFile(signed, null, {});
    assert.equal(verified.checks.externalTrust.status, 'passed', JSON.stringify(verified.checks.externalTrust));
    ocspServer = spawn(openssl, ['ocsp', '-index', path.join(directory, 'index.txt'),
      '-port', String(ocspPort), '-rsigner', path.join(directory, 'root.pem'),
      '-rkey', path.join(directory, 'root.key'), '-CA', path.join(directory, 'root.pem'),
      '-nmin', '1', '-ndays', '1'], { cwd: directory, stdio: 'ignore',
      env: { ...process.env, OPENSSL_CONF: path.join(directory, 'openssl.cnf') }, windowsHide: true });
    await new Promise(resolve => setTimeout(resolve, 350));
    process.env.AUDIT_EXTERNAL_TRUST_REVOCATION_MODE = 'ocsp';
    const ocspPassed = await verifyExternalTrust(leaf, [leaf]);
    assert.equal(ocspPassed.status, 'passed', JSON.stringify(ocspPassed));
    process.env.AUDIT_EXTERNAL_TRUST_REVOCATION_MODE = 'both';
    const bothPassed = await verifyExternalTrust(leaf, [leaf]);
    assert.equal(bothPassed.status, 'passed', JSON.stringify(bothPassed));
    process.env.AUDIT_EXTERNAL_TRUST_REVOCATION_MODE = 'crl';
    run(directory, ['ca', '-revoke', 'leaf.pem', '-config', 'ca.cnf']);
    run(directory, ['ca', '-gencrl', '-config', 'ca.cnf', '-out', 'revoked-crl.pem']);
    run(directory, ['crl', '-in', 'revoked-crl.pem', '-outform', 'DER', '-out', 'revoked-crl.der']);
    currentCrl = fs.readFileSync(path.join(directory, 'revoked-crl.der'));
    const revoked = await verifyExternalTrust(leaf, [leaf]);
    assert.equal(revoked.status, 'failed', JSON.stringify(revoked));
    assert.equal(revoked.reasonCode, 'external_certificate_revoked');
    process.env.AUDIT_EXTERNAL_TRUST_ROOTS_PATH = path.join(directory, 'root.pem');
    process.env.AUDIT_EXTERNAL_TRUST_ALLOWED_HOSTS = 'example.invalid';
    const forbidden = await verifyExternalTrust(leaf, [leaf]);
    assert.notEqual(forbidden.status, 'passed');
  } finally {
    for (const name of envNames) {
      if (previous[name] == null) delete process.env[name];
      else process.env[name] = previous[name];
    }
    if (ocspServer) ocspServer.kill();
    await new Promise(resolve => server.close(resolve));
    for (const name of fs.readdirSync(directory)) {
      const file = path.join(directory, name);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) fs.rmSync(file, { recursive: true, force: true });
      else fs.unlinkSync(file);
    }
    fs.rmdirSync(directory);
  }
});
