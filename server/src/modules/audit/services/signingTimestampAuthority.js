'use strict';

const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { fail } = require('../utils/signingProtocol');

const execFileAsync = promisify(execFile);
const MAX_TIMESTAMP_BYTES = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;

function opensslPath() {
  return process.env.AUDIT_OPENSSL_PATH || process.env.TEST_OPENSSL_PATH || 'openssl';
}
function validateUrl(value) {
  let url;
  try { url = new URL(String(value || '')); }
  catch (_) { return fail('timestamp_configuration_invalid'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash
    || url.toString().length > 512) fail('timestamp_configuration_invalid');
  return url;
}
function loadTimestampAuthority(row, readProtected) {
  if (!row) return null;
  if (row.type !== 'https-rfc3161-v1') fail('timestamp_configuration_invalid');
  const url = validateUrl(row.url);
  const timeoutMs = row.timeoutMs == null ? DEFAULT_TIMEOUT_MS : Number(row.timeoutMs);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 15000) {
    fail('timestamp_configuration_invalid');
  }
  const rootsPem = readProtected(row.rootPath);
  const roots = cryptoX509List(rootsPem);
  if (!roots.length) fail('timestamp_configuration_invalid');
  roots.forEach(pem => new crypto.X509Certificate(pem));
  const chainPem = row.chainPath ? readProtected(row.chainPath) : '';
  const tlsCaPem = row.tlsCaPath ? readProtected(row.tlsCaPath) : '';
  if (tlsCaPem) new crypto.X509Certificate(tlsCaPem);
  return { type: row.type, url: url.toString(), timeoutMs, rootsPem, chainPem, tlsCaPem };
}
function cryptoX509List(pem) {
  return String(pem || '').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
}
async function openssl(args, options = {}) {
  try {
    return await execFileAsync(opensslPath(), args, {
      encoding: null,
      timeout: options.timeoutMs || DEFAULT_TIMEOUT_MS,
      maxBuffer: 256 * 1024,
      windowsHide: true,
      env: options.env || process.env
    });
  } catch (_) {
    return fail(options.code || 'timestamp_verification_failed');
  }
}
function requestBytes(url, body, timeoutMs, ca) {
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
    const request = https.request(url, {
      method: 'POST',
      rejectUnauthorized: true,
      ca: ca || undefined,
      minVersion: 'TLSv1.2',
      headers: {
        Accept: 'application/timestamp-reply',
        'Content-Type': 'application/timestamp-query',
        'Content-Length': body.length,
        'Cache-Control': 'no-store'
      }
    }, response => {
      if (response.statusCode !== 200) {
        response.resume();
        finish(Object.assign(new Error('timestamp_service_rejected'), { code: 'timestamp_service_rejected' }));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_TIMESTAMP_BYTES) {
          request.destroy();
          finish(Object.assign(new Error('timestamp_response_invalid'), { code: 'timestamp_response_invalid' }));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        if (!settled) finish(null, Buffer.concat(chunks));
      });
    });
    request.on('error', () => finish(Object.assign(new Error('timestamp_service_unavailable'), {
      code: 'timestamp_service_unavailable'
    })));
    timer = setTimeout(() => {
      request.destroy();
      finish(Object.assign(new Error('timestamp_service_timeout'), { code: 'timestamp_service_timeout' }));
    }, timeoutMs);
    request.end(body);
  });
}
async function requestTrustedTimestamp(signature, authority, options = {}) {
  if (!Buffer.isBuffer(signature) || !signature.length || !authority) fail('timestamp_configuration_invalid');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-tsa-'));
  if (process.platform !== 'win32') fs.chmodSync(directory, 0o700);
  const signaturePath = path.join(directory, 'signature.bin');
  const queryPath = path.join(directory, 'request.tsq');
  const responsePath = path.join(directory, 'response.tsr');
  const tokenPath = path.join(directory, 'token.der');
  const rootsPath = path.join(directory, 'roots.pem');
  const chainPath = path.join(directory, 'chain.pem');
  const configPath = path.join(directory, 'openssl.cnf');
  try {
    fs.writeFileSync(configPath, '[openssl_init]\n', { mode: 0o600 });
    const env = { ...process.env, OPENSSL_CONF: configPath };
    fs.writeFileSync(signaturePath, signature, { mode: 0o600 });
    fs.writeFileSync(rootsPath, authority.rootsPem, { mode: 0o600 });
    if (authority.chainPem) fs.writeFileSync(chainPath, authority.chainPem, { mode: 0o600 });
    await openssl(['ts', '-query', '-data', signaturePath, '-sha256', '-cert', '-out', queryPath],
      { timeoutMs: authority.timeoutMs, code: 'timestamp_query_failed', env });
    const query = fs.readFileSync(queryPath);
    const responseBytes = await requestBytes(new URL(authority.url), query, authority.timeoutMs, authority.tlsCaPem);
    fs.writeFileSync(responsePath, responseBytes, { mode: 0o600 });
    const verifyResponse = ['ts', '-verify', '-in', responsePath, '-data', signaturePath,
      '-CAfile', rootsPath].concat(authority.chainPem ? ['-untrusted', chainPath] : []);
    await openssl(verifyResponse, { timeoutMs: authority.timeoutMs, code: 'timestamp_verification_failed', env });
    await openssl(['ts', '-reply', '-in', responsePath, '-token_out', '-out', tokenPath],
      { timeoutMs: authority.timeoutMs, code: 'timestamp_token_invalid', env });
    const token = fs.readFileSync(tokenPath);
    if (!token.length || token.length > MAX_TIMESTAMP_BYTES) fail('timestamp_token_invalid');
    await openssl(['ts', '-verify', '-token_in', '-in', tokenPath, '-data', signaturePath,
      '-CAfile', rootsPath].concat(authority.chainPem ? ['-untrusted', chainPath] : []),
    { timeoutMs: authority.timeoutMs, code: 'timestamp_token_invalid', env });
    return token;
  } finally {
    for (const name of fs.readdirSync(directory)) {
      try { fs.unlinkSync(path.join(directory, name)); } catch (_) {}
    }
    try { fs.rmdirSync(directory); } catch (_) {}
  }
}
async function verifyTrustedTimestamp(token, signature, authority) {
  if (!authority) return { status: 'indeterminate', reasonCode: 'timestamp_roots_missing' };
  if (!Buffer.isBuffer(token) || !token.length || token.length > MAX_TIMESTAMP_BYTES
    || !Buffer.isBuffer(signature) || !signature.length) {
    return { status: 'failed', reasonCode: 'timestamp_token_invalid' };
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-tsa-verify-'));
  if (process.platform !== 'win32') fs.chmodSync(directory, 0o700);
  const tokenPath = path.join(directory, 'token.der');
  const signaturePath = path.join(directory, 'signature.bin');
  const rootsPath = path.join(directory, 'roots.pem');
  const chainPath = path.join(directory, 'chain.pem');
  const configPath = path.join(directory, 'openssl.cnf');
  try {
    fs.writeFileSync(configPath, '[openssl_init]\n', { mode: 0o600 });
    const env = { ...process.env, OPENSSL_CONF: configPath };
    fs.writeFileSync(tokenPath, token, { mode: 0o600 });
    fs.writeFileSync(signaturePath, signature, { mode: 0o600 });
    fs.writeFileSync(rootsPath, authority.rootsPem, { mode: 0o600 });
    if (authority.chainPem) fs.writeFileSync(chainPath, authority.chainPem, { mode: 0o600 });
    await openssl(['ts', '-verify', '-token_in', '-in', tokenPath, '-data', signaturePath,
      '-CAfile', rootsPath].concat(authority.chainPem ? ['-untrusted', chainPath] : []),
    { timeoutMs: authority.timeoutMs, code: 'timestamp_verification_failed', env });
    return { status: 'passed', reasonCode: 'timestamp_verified' };
  } catch (error) {
    return { status: 'failed', reasonCode: /^timestamp_[a-z_]+$/.test(error && error.code || '')
      ? error.code : 'timestamp_verification_failed' };
  } finally {
    for (const name of fs.readdirSync(directory)) {
      try { fs.unlinkSync(path.join(directory, name)); } catch (_) {}
    }
    try { fs.rmdirSync(directory); } catch (_) {}
  }
}

module.exports = { loadTimestampAuthority, requestTrustedTimestamp, verifyTrustedTimestamp };
