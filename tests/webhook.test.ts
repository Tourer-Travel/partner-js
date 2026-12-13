import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { Webhook } from '../src/index.js';

const SECRET = 'ornek_webhook_sirri_0123456789';
const EVENT_ID = '9f2c4e7a1b3d4c5e8a0b1c2d3e4f5a6b';
const TS = 1765540800;
const BODY =
  '{"event":"test.ping","message":"Webhook test from Agency Dashboard","agency_id":1,"timestamp":"2025-12-12T15:00:00+03:00"}';
const SIGNATURE = 'sha256=76cf3e74caf0f3e3b138ff4b5ea7fa55717a5bd85e8dd41d8c1ff1d9e5be0c12';

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-tourer-event-id': EVENT_ID,
    'X-Tourer-Timestamp': String(TS),
    'X-Tourer-Signature': SIGNATURE,
    ...extra,
  };
}

test('documented vector verifies', () => {
  assert.equal(Webhook.verify(BODY, headers(), SECRET, { now: TS }), true);
});

test('Headers instance and Buffer body are accepted', () => {
  assert.equal(Webhook.verify(Buffer.from(BODY), new Headers(headers()), SECRET, { now: TS }), true);
});

test('Node style lower-case header map is accepted', () => {
  const lower: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(headers())) lower[k.toLowerCase()] = [v];
  assert.equal(Webhook.verify(BODY, lower, SECRET, { now: TS }), true);
});

test('wrong secret, tampered body and empty secret fail', () => {
  assert.equal(Webhook.verify(BODY, headers(), 'baska', { now: TS }), false);
  assert.equal(Webhook.verify(BODY + ' ', headers(), SECRET, { now: TS }), false);
  assert.equal(Webhook.verify(BODY, headers(), '', { now: TS }), false);
});

test('missing or malformed headers fail', () => {
  const noId = headers();
  delete noId['x-tourer-event-id'];
  assert.equal(Webhook.verify(BODY, noId, SECRET, { now: TS }), false);
  assert.equal(Webhook.verify(BODY, headers({ 'X-Tourer-Timestamp': 'abc' }), SECRET, { now: TS }), false);
  assert.equal(Webhook.verify(BODY, headers({ 'X-Tourer-Signature': 'sha256=' }), SECRET, { now: TS }), false);
});

test('tolerance boundary', () => {
  assert.equal(Webhook.verify(BODY, headers(), SECRET, { now: TS + 60 }), true);
  assert.equal(Webhook.verify(BODY, headers(), SECRET, { now: TS + 61 }), false);
  assert.equal(Webhook.verify(BODY, headers(), SECRET, { now: TS + 61, tolerance: 300 }), true);
});

test('previous signature header is accepted after rotation', () => {
  const oldSecret = 'eski_anahtar';
  const previous = 'sha256=' + createHmac('sha256', oldSecret).update(`${EVENT_ID}.${TS}.${BODY}`).digest('hex');
  const rotated = headers({ 'X-Tourer-Signature': 'sha256=' + 'f'.repeat(64), 'X-Tourer-Signature-Previous': previous });
  assert.equal(Webhook.verify(BODY, rotated, SECRET, { now: TS }), false);
  assert.equal(Webhook.verify(BODY, rotated, SECRET, { now: TS, previousSecret: oldSecret }), true);
});

test('previous header signed with the new secret is accepted', () => {
  const rotated = headers({ 'X-Tourer-Signature': 'sha256=' + 'f'.repeat(64), 'X-Tourer-Signature-Previous': SIGNATURE });
  assert.equal(Webhook.verify(BODY, rotated, SECRET, { now: TS }), true);
});
