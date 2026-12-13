import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, TourerApiError, TourerNetworkError, sign } from '../src/index.js';
import type { FetchLike } from '../src/index.js';

const KEY = 'pk_test_ORNEK';
const SECRET = 'ornek_gizli_anahtar_0123456789abcdef';

interface Recorded {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

type Step = { status: number; body: unknown; headers?: Record<string, string> } | Error;

function ok(data: unknown): Step {
  return { status: 200, body: { success: true, data } };
}

function setup(steps: Step[], options: Record<string, unknown> = {}) {
  const requests: Recorded[] = [];
  const sleeps: number[] = [];
  let n = 0;
  const fetchMock: FetchLike = async (url, init) => {
    requests.push({ url, method: init.method, headers: init.headers, body: init.body });
    const step = steps.shift();
    if (step === undefined) throw new Error('no more steps');
    if (step instanceof Error) throw step;
    const headers = new Map(Object.entries(step.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      status: step.status,
      headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
      text: async () => (typeof step.body === 'string' ? step.body : JSON.stringify(step.body)),
    };
  };
  const client = new Client(KEY, SECRET, {
    fetch: fetchMock,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    clock: () => '1765540800',
    nonceFactory: () => `nonce-${String(++n).padStart(8, '0')}`,
    ...options,
  });
  return { client, requests, sleeps };
}

const searchParams = {
  from_lat: 36.8987,
  from_lng: 30.8005,
  to_lat: 36.86,
  to_lng: 31.05,
  date: '2027-05-15',
  time: '14:00',
  passengers: 3,
};

test('body is serialised once and signed as sent', async () => {
  const { client, requests } = setup([ok({ vehicles: [], count: 0 })]);
  await client.search({ ...searchParams, currency: 'EUR' });
  const req = requests[0]!;
  assert.equal(req.url, 'https://tourertravel.com/api/partner/v1/search');
  assert.equal(req.method, 'POST');
  assert.equal(req.body, JSON.stringify({ ...searchParams, currency: 'EUR' }));
  const expected = sign('POST', '/api/partner/v1/search', req.body!, KEY, SECRET, {
    timestamp: '1765540800',
    nonce: 'nonce-00000001',
  });
  assert.equal(req.headers['X-Partner-Signature'], expected['X-Partner-Signature']);
  assert.equal(req.headers['Content-Type'], 'application/json');
  assert.equal(req.headers['X-Partner-Key'], KEY);
});

test('GET signs the query string and skips undefined values', async () => {
  const { client, requests } = setup([ok({ vehicles: [], count: 0 })]);
  await client.vehicles();
  assert.equal(requests[0]!.url, 'https://tourertravel.com/api/partner/v1/vehicles');
  assert.equal(requests[0]!.body, undefined);
  assert.equal(requests[0]!.headers['Content-Type'], undefined);

  const second = setup([ok({ order_token: 't' })]);
  await second.client.orderStatus('a b/c', 'tr');
  const req = second.requests[0]!;
  assert.equal(req.url, 'https://tourertravel.com/api/partner/v1/order_status?token=a%20b%2Fc&language=tr');
  const expected = sign('GET', '/api/partner/v1/order_status', '', KEY, SECRET, {
    query: 'token=a%20b%2Fc&language=tr',
    timestamp: '1765540800',
    nonce: 'nonce-00000001',
  });
  assert.equal(req.headers['X-Partner-Signature'], expected['X-Partner-Signature']);
});

test('custom baseUrl path is part of the signed path', async () => {
  const { client, requests } = setup([ok({ min_advance_hours: 2 })], { baseUrl: 'https://example.test/x/api/partner/v1/' });
  const result = await client.minAdvance({ from_lat: 1, from_lng: 2, to_lat: 3, to_lng: 4 });
  assert.equal(result.min_advance_hours, 2);
  const req = requests[0]!;
  assert.equal(req.url, 'https://example.test/x/api/partner/v1/min_advance?from_lat=1&from_lng=2&to_lat=3&to_lng=4');
  const expected = sign('GET', '/x/api/partner/v1/min_advance', '', KEY, SECRET, {
    query: 'from_lat=1&from_lng=2&to_lat=3&to_lng=4',
    timestamp: '1765540800',
    nonce: 'nonce-00000001',
  });
  assert.equal(req.headers['X-Partner-Signature'], expected['X-Partner-Signature']);
});

test('checkout sends a truncated idempotency key and is not retried', async () => {
  const { client, requests } = setup([{ status: 503, body: { success: false, error: 'busy' } }]);
  await assert.rejects(
    client.checkout(
      {
        vehicle_id: 37,
        from_lat: 1,
        from_lng: 2,
        to_lat: 3,
        to_lng: 4,
        from_name: 'A',
        to_name: 'B',
        date: '2027-05-15',
        time: '14:00',
        passengers: 2,
        cancel_url: 'https://example.com/iptal',
      },
      'k'.repeat(200),
    ),
    (e: unknown) => e instanceof TourerApiError && e.status === 503,
  );
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.headers['X-Idempotency-Key'], 'k'.repeat(128));
  assert.match(requests[0]!.body!, /"cancel_url":"https:\/\/example.com\/iptal"/);
});

test('updateBooking uses PATCH and cancel omits reason when absent', async () => {
  const patch = setup([ok({ booking_id: 'PTR-1', short_code: null, updated: ['comments'] })]);
  const result = await patch.client.updateBooking({ booking_id: 'PTR-1', comments: 'not' });
  assert.deepEqual(result.updated, ['comments']);
  assert.equal(patch.requests[0]!.method, 'PATCH');
  assert.equal(patch.requests[0]!.url, 'https://tourertravel.com/api/partner/v1/booking');

  const cancel = setup([ok({ order_token: 'tok', status: 'cancelled' })]);
  await cancel.client.cancel('tok');
  assert.equal(cancel.requests[0]!.body, '{"order_token":"tok"}');
  const withReason = setup([ok({ order_token: 'tok', status: 'cancelled' })]);
  await withReason.client.cancel('tok', 'musteri vazgecti');
  assert.equal(withReason.requests[0]!.body, '{"order_token":"tok","reason":"musteri vazgecti"}');
});

test('payment returns data with the newer fields', async () => {
  const { client } = setup([
    ok({ status: 'confirmed', booking_id: 'PTR-1', short_code: 'TT-ABC123', payment_method: 'cash', amount: 100, currency: 'EUR', extras_total: 10, amount_owed: 110 }),
  ]);
  const data = await client.payment({
    order_token: 'tok',
    payment_method: 'cash',
    customer: { first_name: 'Test', last_name: 'Kisi', email: 'test@example.com', phone: '+900000000000' },
  });
  assert.equal(data.extras_total, 10);
  assert.equal(data.amount_owed, 110);
});

test('safe request retries on 429 and honours Retry-After', async () => {
  const { client, requests, sleeps } = setup([
    { status: 429, body: { success: false, error: 'slow' }, headers: { 'Retry-After': '7' } },
    ok({ vehicles: [], count: 0 }),
  ]);
  await client.search(searchParams);
  assert.equal(requests.length, 2);
  assert.deepEqual(sleeps, [7000]);
  assert.notEqual(requests[0]!.headers['X-Partner-Nonce'], requests[1]!.headers['X-Partner-Nonce']);
  assert.notEqual(requests[0]!.headers['X-Partner-Signature'], requests[1]!.headers['X-Partner-Signature']);
});

test('Retry-After is capped at 60 seconds and backoff doubles', async () => {
  const capped = setup([
    { status: 429, body: {}, headers: { 'Retry-After': '999' } },
    ok({ min_advance_hours: 1 }),
  ]);
  await capped.client.minAdvance({ from_lat: 1, from_lng: 2, to_lat: 3, to_lng: 4 });
  assert.deepEqual(capped.sleeps, [60000]);

  const backoff = setup([
    { status: 502, body: {} },
    { status: 503, body: {} },
    ok({ vehicles: [], count: 0 }),
  ]);
  await backoff.client.vehicles();
  assert.deepEqual(backoff.sleeps, [1000, 2000]);
});

test('retries stop after maxRetries and the last error is thrown', async () => {
  const { client, requests } = setup(
    [
      { status: 429, body: { success: false, error: 'rate' } },
      { status: 429, body: { success: false, error: 'rate' } },
    ],
    { maxRetries: 1 },
  );
  await assert.rejects(client.search(searchParams), (e: unknown) => e instanceof TourerApiError && e.status === 429);
  assert.equal(requests.length, 2);
});

test('write endpoints are never retried', async () => {
  const { client, requests } = setup([{ status: 429, body: { success: false, error: 'rate' } }]);
  await assert.rejects(client.cancel('tok'), TourerApiError);
  assert.equal(requests.length, 1);
});

test('API error exposes status, code, details and retryAfter', async () => {
  const { client } = setup([
    {
      status: 422,
      body: { success: false, error: 'Validation failed', errors: { passengers: 'too many' } },
      headers: { 'Retry-After': '3' },
    },
  ]);
  try {
    await client.search(searchParams);
    assert.fail('should throw');
  } catch (e) {
    assert.ok(e instanceof TourerApiError);
    assert.equal(e.status, 422);
    assert.equal(e.code, 'Validation failed');
    assert.deepEqual(e.details, { passengers: 'too many' });
    assert.equal(e.retryAfter, 3);
    assert.match(e.rawBody, /Validation failed/);
    assert.equal(e.message, 'Validation failed');
  }
});

test('non-JSON error body and success:false envelope', async () => {
  const html = setup([{ status: 500, body: '<html>boom</html>' }]);
  await assert.rejects(html.client.cancel('t'), (e: unknown) => e instanceof TourerApiError && e.status === 500 && e.code === '' && e.message === 'HTTP 500');

  const envelope = setup([{ status: 200, body: { success: false, error: 'nope' } }]);
  await assert.rejects(envelope.client.cancel('t'), (e: unknown) => e instanceof TourerApiError && e.code === 'nope');

  const invalid = setup([{ status: 200, body: 'not json' }]);
  await assert.rejects(invalid.client.cancel('t'), TourerApiError);
});

test('network errors are retried on safe requests then wrapped', async () => {
  const { client, requests } = setup([new Error('ECONNRESET'), ok({ vehicles: [], count: 0 })]);
  await client.vehicles();
  assert.equal(requests.length, 2);

  const failing = setup([new Error('down'), new Error('down'), new Error('down')]);
  await assert.rejects(failing.client.vehicles(), TourerNetworkError);
  assert.equal(failing.requests.length, 3);

  const write = setup([new Error('down')]);
  await assert.rejects(write.client.cancel('t'), TourerNetworkError);
  assert.equal(write.requests.length, 1);
});

test('missing credentials are rejected', () => {
  assert.throws(() => new Client('', 'x'), TypeError);
  assert.throws(() => new Client('x', ''), TypeError);
});
