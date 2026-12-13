import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sign, stringToSign } from '../src/index.js';

const KEY = 'pk_test_ORNEK';
const SECRET = 'ornek_gizli_anahtar_0123456789abcdef';
const TS = '1765540800';
const NONCE = '3f1c9a0e7b2d4c5a8e6f1b0d2c3a4e5f';

test('vector 1: POST with body', () => {
  const body =
    '{"from_lat":36.8987,"from_lng":30.8005,"to_lat":36.86,"to_lng":31.05,"date":"2027-05-15","time":"14:00","passengers":3,"currency":"EUR"}';
  assert.equal(
    stringToSign('POST', '/api/partner/v1/search', '', TS, NONCE, body),
    [
      'POST',
      '/api/partner/v1/search',
      '',
      TS,
      NONCE,
      'd5c014a656640f5023ee1efcc5e728d3a7776ffc3907d4e11658f0cf5985f9d4',
    ].join('\n'),
  );
  const headers = sign('POST', '/api/partner/v1/search', body, KEY, SECRET, { timestamp: TS, nonce: NONCE });
  assert.equal(
    headers['X-Partner-Signature'],
    'f66c2e48688450c49071b9919a9ebf364c3ba5598e5d7aeda5e9a9bcf6ca64d9',
  );
  assert.equal(headers['X-Partner-Key'], KEY);
  assert.equal(headers['X-Partner-Timestamp'], TS);
  assert.equal(headers['X-Partner-Nonce'], NONCE);
});

test('vector 2: GET with query string', () => {
  const query = 'token=3f9a1c07d5b84e62a0c91b7e4d2f8a56c1e03b9d7a48f625e0b1c9d3a7f40e82';
  const headers = sign('GET', '/api/partner/v1/order_status', '', KEY, SECRET, {
    query,
    timestamp: TS,
    nonce: NONCE,
  });
  assert.equal(
    headers['X-Partner-Signature'],
    'bf580471c58c33be329534e884cf7dfc0ce6f7eed543ebbe5593bb900aa376a6',
  );
});

test('timestamp and nonce are generated when omitted', () => {
  const a = sign('GET', '/p', '', KEY, SECRET);
  const b = sign('GET', '/p', '', KEY, SECRET);
  assert.match(a['X-Partner-Timestamp'], /^\d{10}$/);
  assert.match(a['X-Partner-Nonce'], /^[0-9a-f]{32}$/);
  assert.notEqual(a['X-Partner-Nonce'], b['X-Partner-Nonce']);
});
