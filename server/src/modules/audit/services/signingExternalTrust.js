'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const MAX_REVOCATION_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;
const sha256Hex = value => crypto.createHash('sha256').update(value).digest('hex');

function opensslPath() {
  return process.env.AUDIT_OPENSSL_PATH || process.env.TEST_OPENSSL_PATH || 'openssl';
}
function readProtected(filePath) {
  if (!path.isAbsolute(String(filePath || ''))) return '';
  try {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_REVOCATION_BYTES
      || (process.platform !== 'win32' && (stat.mode & 0o077))) return '';
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) { return ''; }
}
function certificateList(pem) {
  return String(pem || '').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
}
function loadPolicy() {
  const rootsPath = process.env.AUDIT_EXTERNAL_TRUST_ROOTS_PATH;
  if (!rootsPath) return null;
  const rootsPem = readProtected(rootsPath);
  const roots = certificateList(rootsPem);
  if (!roots.length || roots.some(pem => {
    try { new crypto.X509Certificate(pem); return false; } catch (_) { return true; }
  })) return { invalid: true };
  const mode = String(process.env.AUDIT_EXTERNAL_TRUST_REVOCATION_MODE || 'ocsp-or-crl').toLowerCase();
  if (!['ocsp', 'crl', 'both', 'ocsp-or-crl'].includes(mode)) return { invalid: true };
  const allowedHosts = String(process.env.AUDIT_EXTERNAL_TRUST_ALLOWED_HOSTS || '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  return { rootsPem, roots, mode, allowedHosts, timeoutMs: DEFAULT_TIMEOUT_MS };
}
function externalTrustReadiness() {
  const policy = loadPolicy();
  if (!policy) return { ready: false, reasonCode: 'external_trust_not_configured' };
  if (policy.invalid) return { ready: false, reasonCode: 'external_trust_configuration_invalid' };
  return { ready: true, reasonCode: 'external_trust_ready' };
}
function hostAllowed(url, policy) {
  return !policy.allowedHosts.length || policy.allowedHosts.includes(url.hostname.toLowerCase());
}
async function openssl(args, directory, code) {
  const config = path.join(directory, 'openssl.cnf');
  try {
    if (!fs.existsSync(config)) fs.writeFileSync(config, '[openssl_init]\n', { mode: 0o600 });
    return await execFileAsync(opensslPath(), args, {
      encoding: 'utf8',
      timeout: DEFAULT_TIMEOUT_MS,
      maxBuffer: 256 * 1024,
      windowsHide: true,
      env: { ...process.env, OPENSSL_CONF: config }
    });
  } catch (error) {
    const wrapped = new Error(code);
    wrapped.code = code;
    wrapped.output = String(error.stdout || '') + '\n' + String(error.stderr || '');
    throw wrapped;
  }
}
function requestBytes(urlValue, options, directory, policy) {
  let url;
  try { url = new URL(urlValue); } catch (_) { return Promise.reject(new Error('revocation_url_invalid')); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash
    || !hostAllowed(url, policy)) return Promise.reject(new Error('revocation_url_forbidden'));
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    }
    const request = transport.request(url, {
      method: options.method || 'GET',
      minVersion: url.protocol === 'https:' ? 'TLSv1.2' : undefined,
      headers: options.headers || {}
    }, response => {
      if (response.statusCode !== 200) {
        response.resume();
        finish(new Error('revocation_service_rejected'));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_REVOCATION_BYTES) {
          request.destroy();
          finish(new Error('revocation_response_too_large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => { if (!settled) finish(null, Buffer.concat(chunks)); });
    });
    request.on('error', () => finish(new Error('revocation_service_unavailable')));
    timer = setTimeout(() => {
      request.destroy();
      finish(new Error('revocation_service_timeout'));
    }, policy.timeoutMs);
    if (options.body) request.write(options.body);
    request.end();
  });
}
function findIssuer(leaf, candidates) {
  for (const pem of candidates) {
    try {
      const candidate = pem instanceof crypto.X509Certificate ? pem : new crypto.X509Certificate(pem);
      if (!candidate.raw.equals(leaf.raw) && leaf.checkIssued(candidate) && leaf.verify(candidate.publicKey)) {
        return candidate;
      }
    } catch (_) {}
  }
  return null;
}
async function checkOcsp(urls, certificate, issuer, directory, policy, label) {
  if (!issuer || !urls.length) return { status: 'not_available' };
  const issuerPath = path.join(directory, label + '-issuer.pem');
  const leafPath = path.join(directory, label + '-cert.pem');
  const rootsPath = path.join(directory, 'roots.pem');
  const requestPath = path.join(directory, label + '-ocsp-request.der');
  fs.writeFileSync(issuerPath, issuer.toString(), { mode: 0o600 });
  fs.writeFileSync(leafPath, certificate.toString(), { mode: 0o600 });
  await openssl(['ocsp', '-issuer', issuerPath, '-cert', leafPath, '-reqout', requestPath, '-no_nonce'],
    directory, 'ocsp_request_failed');
  const request = fs.readFileSync(requestPath);
  let uncertain = false;
  for (const value of urls) {
    try {
      const response = await requestBytes(value, { method: 'POST',
        headers: { 'Content-Type': 'application/ocsp-request', 'Content-Length': request.length,
          Accept: 'application/ocsp-response' }, body: request }, directory, policy);
      const responsePath = path.join(directory, label + '-ocsp-response.der');
      fs.writeFileSync(responsePath, response, { mode: 0o600 });
      const checked = await openssl(['ocsp', '-respin', responsePath, '-issuer', issuerPath,
        '-cert', leafPath, '-CAfile', rootsPath, '-no_nonce', '-resp_text'],
      directory, 'ocsp_response_invalid');
      const text = String(checked.stdout || '');
      if (/revoked/i.test(text) && !/good/i.test(text)) {
        return { status: 'revoked', reasonCode: 'external_certificate_revoked' };
      }
      if (/(?:certificate status:\s*good|[^\r\n:]+\.pem:\s*good)/i.test(text)) {
        return { status: 'good', reasonCode: 'external_ocsp_good' };
      }
      uncertain = true;
    } catch (_) {
      uncertain = true;
    }
  }
  return { status: uncertain ? 'indeterminate' : 'not_available',
    reasonCode: uncertain ? 'external_ocsp_unverified' : 'external_ocsp_unavailable' };
}
async function checkCrl(urls, certificate, issuer, intermediates, directory, policy, rootsPath, label) {
  if (!issuer || !urls.length) return { status: 'not_available' };
  const issuerPath = path.join(directory, label + '-crl-issuer.pem');
  const leafPath = path.join(directory, label + '-cert.pem');
  const chainPath = path.join(directory, 'intermediates.pem');
  fs.writeFileSync(issuerPath, issuer.toString(), { mode: 0o600 });
  fs.writeFileSync(leafPath, certificate.toString(), { mode: 0o600 });
  if (intermediates.length) fs.writeFileSync(chainPath, intermediates.join('\n'), { mode: 0o600 });
  let uncertain = false;
  for (const value of urls) {
    try {
      const data = await requestBytes(value, { method: 'GET' }, directory, policy);
      const sourcePath = path.join(directory, label + '-downloaded-crl');
      const pemPath = path.join(directory, label + '-crl.pem');
      fs.writeFileSync(sourcePath, data, { mode: 0o600 });
      const isPem = data.subarray(0, 40).toString('ascii').includes('BEGIN X509 CRL');
      await openssl(['crl', '-in', sourcePath, '-inform', isPem ? 'PEM' : 'DER', '-out', pemPath],
        directory, 'external_crl_invalid');
      await openssl(['crl', '-in', pemPath, '-CAfile', issuerPath, '-noout'],
        directory, 'external_crl_signature_invalid');
      const verify = ['verify', '-CAfile', rootsPath, '-CRLfile', pemPath, '-crl_check', leafPath];
      if (intermediates.length) verify.splice(3, 0, '-untrusted', chainPath);
      try {
        const checked = await openssl(verify, directory, 'external_crl_unverified');
        if (/OK/i.test(String(checked.stdout || ''))) return { status: 'good', reasonCode: 'external_crl_good' };
        uncertain = true;
      } catch (error) {
        if (/revoked/i.test(error.output || '')) {
          return { status: 'revoked', reasonCode: 'external_certificate_revoked' };
        }
        uncertain = true;
      }
    } catch (_) {
      uncertain = true;
    }
  }
  return { status: uncertain ? 'indeterminate' : 'not_available',
    reasonCode: uncertain ? 'external_crl_unverified' : 'external_crl_unavailable' };
}
async function verifyExternalTrust(certificatePem, certificateChainPems = []) {
  const policy = loadPolicy();
  if (!policy) return { status: 'indeterminate', reasonCode: 'external_trust_not_configured' };
  if (policy.invalid) return { status: 'failed', reasonCode: 'external_trust_configuration_invalid' };
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-external-trust-'));
  if (process.platform !== 'win32') fs.chmodSync(directory, 0o700);
  const leafPath = path.join(directory, 'leaf.pem');
  const intermediatesPath = path.join(directory, 'intermediates.pem');
  const rootsPath = path.join(directory, 'roots.pem');
  try {
    const leaf = new crypto.X509Certificate(certificatePem);
    const intermediates = certificateChainPems.filter(pem => {
      try { return !new crypto.X509Certificate(pem).raw.equals(leaf.raw); } catch (_) { return false; }
    });
    fs.writeFileSync(leafPath, certificatePem, { mode: 0o600 });
    fs.writeFileSync(rootsPath, policy.rootsPem, { mode: 0o600 });
    if (intermediates.length) fs.writeFileSync(intermediatesPath, intermediates.join('\n'), { mode: 0o600 });
    const verify = ['verify', '-CAfile', rootsPath];
    if (intermediates.length) verify.push('-untrusted', intermediatesPath);
    verify.push(leafPath);
    try {
      await openssl(verify, directory, 'external_certificate_chain_invalid');
    } catch (_) {
      return { status: 'failed', reasonCode: 'external_certificate_chain_invalid' };
    }
    const usage = await openssl(['x509', '-in', leafPath, '-noout', '-ext', 'extendedKeyUsage'],
      directory, 'external_certificate_usage_unavailable');
    if (!/(Document Signing|1\.3\.6\.1\.5\.5\.7\.3\.36)/i.test(String(usage.stdout || ''))) {
      return { status: 'failed', reasonCode: 'external_document_signing_usage_missing' };
    }
    const intermediateCertificates = intermediates.map(pem => new crypto.X509Certificate(pem));
    const rootCertificates = policy.roots.map(pem => new crypto.X509Certificate(pem));
    const candidateIssuers = intermediateCertificates.concat(rootCertificates);
    const rootFingerprints = new Set(rootCertificates.map(cert => sha256Hex(cert.raw)));
    const chain = [leaf].concat(intermediateCertificates
      .filter(cert => !rootFingerprints.has(sha256Hex(cert.raw))));
    const states = { ocsp: [], crl: [] };
    for (let index = 0; index < chain.length; index += 1) {
      const certificate = chain[index];
      const issuer = findIssuer(certificate, candidateIssuers);
      if (!issuer) return { status: 'failed', reasonCode: 'external_certificate_issuer_missing' };
      const certificatePath = path.join(directory, 'chain-' + index + '.pem');
      fs.writeFileSync(certificatePath, certificate.toString(), { mode: 0o600 });
      let ocspUrls = [];
      let crlUrls = [];
      try {
        const ocsp = await openssl(['x509', '-in', certificatePath, '-noout', '-ocsp_uri'],
          directory, 'ocsp_uri_unavailable');
        ocspUrls = String(ocsp.stdout || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
      } catch (_) {}
      try {
        const crl = await openssl(['x509', '-in', certificatePath, '-noout', '-ext', 'crlDistributionPoints'],
          directory, 'crl_endpoint_unavailable');
        crlUrls = [...String(crl.stdout || '').matchAll(/URI:([^\s\r\n]+)/g)].map(match => match[1]);
      } catch (_) {}
      const ocsp = policy.mode === 'crl' ? { status: 'not_required' }
        : await checkOcsp(ocspUrls, certificate, issuer, directory, policy, 'chain-' + index);
      if (ocsp.status === 'revoked') return { status: 'failed', reasonCode: ocsp.reasonCode };
      const crl = policy.mode === 'ocsp' ? { status: 'not_required' }
        : await checkCrl(crlUrls, certificate, issuer, intermediates, directory, policy, rootsPath,
          'chain-' + index);
      if (crl.status === 'revoked') return { status: 'failed', reasonCode: crl.reasonCode };
      states.ocsp.push(ocsp.status);
      states.crl.push(crl.status);
    }
    const required = policy.mode === 'both' ? ['ocsp', 'crl'] : policy.mode === 'ocsp' ? ['ocsp']
      : policy.mode === 'crl' ? ['crl'] : ['ocsp', 'crl'];
    if (required.every(name => states[name].every(status => status === 'good'))) {
      return { status: 'passed', reasonCode: 'external_trust_verified' };
    }
    if (required.some(name => states[name].every(status => status === 'good'))) {
      return policy.mode === 'ocsp-or-crl'
        ? { status: 'passed', reasonCode: 'external_trust_verified' }
        : { status: 'indeterminate', reasonCode: 'external_revocation_partial' };
    }
    return { status: 'indeterminate', reasonCode: 'external_revocation_unverified' };
  } catch (_) {
    return { status: 'failed', reasonCode: 'external_trust_verification_failed' };
  } finally {
    for (const name of fs.readdirSync(directory)) {
      try { fs.unlinkSync(path.join(directory, name)); } catch (_) {}
    }
    try { fs.rmdirSync(directory); } catch (_) {}
  }
}

module.exports = { verifyExternalTrust, externalTrustReadiness };
