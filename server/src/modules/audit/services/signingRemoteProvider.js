'use strict';

const crypto = require('crypto');
const https = require('https');
const { fail } = require('../utils/signingProtocol');

const MAX_RESPONSE_BYTES = 16 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;

function readProtectedPem(filePath, readProtected) {
  if (!filePath) return '';
  const value = readProtected(filePath);
  return /-----BEGIN .+-----/.test(value) ? value : fail('signing_provider_configuration_invalid');
}

function validateUrl(value) {
  let url;
  try { url = new URL(String(value || '')); }
  catch (_) { return fail('signing_provider_configuration_invalid'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash
    || url.toString().length > 512) fail('signing_provider_configuration_invalid');
  return url;
}

function createRemoteSigner(entry, readProtected, certificate, keyVersion) {
  if (!entry || entry.type !== 'https-json-v1') fail('signing_provider_configuration_invalid');
  const url = validateUrl(entry.url);
  const timeoutMs = entry.timeoutMs == null ? DEFAULT_TIMEOUT_MS : Number(entry.timeoutMs);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 15000) {
    fail('signing_provider_configuration_invalid');
  }
  const caPem = readProtectedPem(entry.caPath, readProtected);
  const clientCertificatePem = readProtectedPem(entry.clientCertificatePath, readProtected);
  const clientPrivateKeyPem = readProtectedPem(entry.clientPrivateKeyPath, readProtected);
  if (Boolean(clientCertificatePem) !== Boolean(clientPrivateKeyPem)) {
    fail('signing_provider_configuration_invalid');
  }
  if (clientCertificatePem) {
    const clientCertificate = new crypto.X509Certificate(clientCertificatePem);
    const privateKey = crypto.createPrivateKey(clientPrivateKeyPem);
    if (!crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
      .equals(clientCertificate.publicKey.export({ type: 'spki', format: 'der' }))) {
      fail('signing_provider_configuration_invalid');
    }
  }
  const certificateFingerprint = crypto.createHash('sha256').update(certificate.raw).digest('hex');
  if (entry.certificateFingerprint !== certificateFingerprint) fail('signing_provider_certificate_mismatch');
  if (certificate.publicKey.asymmetricKeyType !== 'rsa'
    || certificate.publicKey.asymmetricKeyDetails.modulusLength < 3072) {
    fail('signing_provider_key_unsupported');
  }
  return async function signWithRemoteProvider(bytes) {
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 256 * 1024) {
      fail('signing_provider_request_invalid');
    }
    const digest = crypto.createHash('sha256').update(bytes).digest('base64');
    const requestBytes = Buffer.from(JSON.stringify({
      version: 1,
      keyVersion,
      algorithm: 'RSA-SHA256',
      purpose: 'cms-signed-attributes',
      digest
    }), 'utf8');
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
        ca: caPem || undefined,
        cert: clientCertificatePem || undefined,
        key: clientPrivateKeyPem || undefined,
        minVersion: 'TLSv1.2',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': requestBytes.length,
          'Cache-Control': 'no-store'
        }
      }, response => {
        const chunks = [];
        let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            request.destroy();
            finish(Object.assign(new Error('signing_provider_response_too_large'), {
              code: 'signing_provider_response_invalid'
            }));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (settled) return;
          if (response.statusCode !== 200) {
            finish(Object.assign(new Error('signing_provider_request_failed'), {
              code: 'signing_provider_request_failed'
            }));
            return;
          }
          try {
            const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (!result || result.version !== 1 || result.keyVersion !== keyVersion
              || result.algorithm !== 'RSA-SHA256'
              || result.certificateFingerprint !== certificateFingerprint
              || typeof result.signature !== 'string') fail('signing_provider_response_invalid');
            const signature = Buffer.from(result.signature, 'base64');
            if (!signature.length || signature.toString('base64') !== result.signature
              || !crypto.verify('sha256', bytes, certificate.publicKey, signature)) {
              fail('signing_provider_signature_invalid');
            }
            finish(null, signature);
          } catch (error) {
            const code = /^signing_provider_[a-z_]+$/.test(error && error.code || '')
              ? error.code : 'signing_provider_response_invalid';
            finish(Object.assign(new Error(code), { code }));
          }
        });
      });
      request.on('error', () => finish(Object.assign(new Error('signing_provider_unavailable'), {
        code: 'signing_provider_unavailable'
      })));
      timer = setTimeout(() => {
        request.destroy();
        finish(Object.assign(new Error('signing_provider_timeout'), {
          code: 'signing_provider_timeout'
        }));
      }, timeoutMs);
      request.end(requestBytes);
    });
  };
}

module.exports = { createRemoteSigner };
