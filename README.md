<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.png">
    <img src=".github/logo-light.png" alt="Tourer Travel" width="240">
  </picture>
</p>

# Tourer Travel Partner API - JavaScript / TypeScript

[![CI](https://github.com/Tourer-Travel/partner-js/actions/workflows/ci.yml/badge.svg)](https://github.com/Tourer-Travel/partner-js/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

JavaScript and TypeScript client for the Tourer Travel Partner API. It signs requests with HMAC-SHA256 and verifies webhook signatures. It has no runtime dependencies, ships ESM and CommonJS builds with type declarations, and needs Node.js 18 or later (global `fetch` and `node:crypto`).

Status: 0.x release. Docs: https://docs.tourertravel.com

## Install

```bash
npm install @tourertravel/partner
```

## Quick start

Get `apiKey` and `apiSecret` from the API settings of the agency panel. Use a key that starts with `pk_test_` for testing.

```ts
import { Client, TourerApiError } from '@tourertravel/partner';

const client = new Client(process.env.TOURER_API_KEY!, process.env.TOURER_API_SECRET!);

try {
  const result = await client.search({
    from_lat: 36.8987,
    from_lng: 30.8005,
    to_lat: 36.86,
    to_lng: 31.05,
    date: '2027-05-15',
    time: '14:00',
    passengers: 3,
    currency: 'EUR',
  });
  console.log(result.vehicles.map((v) => `${v.name}: ${v.display_price} ${v.currency}`));
} catch (error) {
  if (error instanceof TourerApiError) {
    console.error(error.status, error.code, error.details);
  } else {
    throw error;
  }
}
```

CommonJS works the same way: `const { Client } = require('@tourertravel/partner');`

Each method resolves with the `data` field of the response, typed from the OpenAPI file. See the Partner API reference for request fields.

| Method | Endpoint | OpenAPI operationId |
|---|---|---|
| `search(params)` | `POST /search` | `searchVehicles` |
| `quote(params)` | `POST /quote` | `quoteVehicles` |
| `vehicles(language?)` | `GET /vehicles` | `listVehicles` |
| `minAdvance(params)` | `GET /min_advance` | `getMinAdvance` |
| `checkout(params, idempotencyKey?)` | `POST /checkout` | `createCheckout` |
| `payment(params)` | `POST /payment` | `payOrder` |
| `orderStatus(token, language?)` | `GET /order_status` | `getOrderStatus` |
| `updateBooking(params)` | `PATCH /booking` | `updateBooking` |
| `cancel(orderToken, reason?)` | `POST /cancel` | `cancelOrder` |

A booking from search to payment:

```ts
const checkout = await client.checkout(
  {
    vehicle_id: result.vehicles[0].vehicle_id,
    from_lat: 36.8987,
    from_lng: 30.8005,
    to_lat: 36.86,
    to_lng: 31.05,
    from_name: 'Antalya Airport (AYT)',
    to_name: 'Belek',
    date: '2027-05-15',
    time: '14:00',
    passengers: 3,
    currency: 'EUR',
  },
  'order-7f3a9c',
);

const payment = await client.payment({
  order_token: checkout.order_token,
  payment_method: 'cash',
  customer: { first_name: 'Ada', last_name: 'Test', email: 'ada@example.com', phone: '+900000000000' },
});
console.log(payment.status, payment.amount_owed);
```

## Options

```ts
const client = new Client(key, secret, {
  baseUrl: 'https://tourertravel.com/api/partner/v1',
  timeout: 30000,
  maxRetries: 2,
});
```

- `timeout` is in milliseconds. `maxRetries` is the number of extra attempts for retryable requests.
- Retries happen only on read-only requests: the `GET` endpoints, `/search` and `/quote`. They are retried on network errors and on `429`, `502`, `503`, `504`. A `Retry-After` header is honoured up to 60 seconds, otherwise the delay is 1, 2, 4 seconds, up to 8. Each attempt is re-signed with a fresh timestamp and nonce.
- Write endpoints (`/checkout`, `/payment`, `/booking`, `/cancel`) are never retried automatically. `checkout` accepts an `X-Idempotency-Key` value as its second argument.
- Set `maxRetries: 0` to turn retries off.

## Error handling

Non-2xx responses and `success: false` bodies throw `TourerApiError`:

- `status`: HTTP status code
- `code`: the `error` message from the response
- `details`: the `errors` object from the response, `{}` when absent
- `rawBody`: the response body as text
- `retryAfter`: seconds from `Retry-After`, or `null`

Connection failures and timeouts throw `TourerNetworkError`, with the original error in `cause`.

## Webhook verification

Pass the raw body, the headers and the webhook secret. The webhook secret is separate from the API secret. Verify before parsing the JSON, using the exact bytes you received.

```ts
import express from 'express';
import { Webhook } from '@tourertravel/partner';

const app = express();

app.post('/tourer-webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const ok = Webhook.verify(req.body, req.headers, process.env.TOURER_WEBHOOK_SECRET!);
  if (!ok) {
    res.sendStatus(401);
    return;
  }
  const event = JSON.parse(req.body.toString('utf8'));
  res.sendStatus(200);
});
```

`rawBody` can be a string, a `Buffer` or a `Uint8Array`. `headers` can be a Node.js header object or a fetch `Headers` instance.

```ts
Webhook.verify(rawBody, headers, secret, { previousSecret: oldSecret, tolerance: 60 });
```

- The signed text is `event_id.timestamp.body` and the header value starts with `sha256=`.
- `tolerance` is the allowed timestamp drift in seconds, 60 by default.
- `X-Tourer-Signature-Previous` is also checked, which covers the first minutes after a secret rotation. Pass `previousSecret` if you still hold the old secret.
- Comparison is constant time.

## Signing helper

`sign()` produces the four auth headers on its own, which is useful with your own HTTP client. Serialise the body once and send the same string.

```ts
import { sign } from '@tourertravel/partner';

const body = JSON.stringify({ order_token: 'abc' });
const headers = sign('POST', '/api/partner/v1/cancel', body, apiKey, apiSecret);
```

For a request with a query string, pass it without the leading `?` as `{ query: 'token=abc' }`.

## Warnings

- Test mode still creates records. Orders created with a `pk_test_` key become test reservations but they are real records. Cancel them with `cancel()` after your tests.
- Keep `apiSecret` on your server only. Never put it in a browser, a mobile app or source code.
- `payment()` with `payment_method: 'card'` sends card data. Do not log request bodies.

## Tests

```bash
npm install
npm test
npm run build
```

Tests make no network calls. The signature tests use the two test vectors from the Partner API authentication page and the webhook test uses the vector from the webhooks page, byte for byte.

## License

MIT. See the `LICENSE` file.
