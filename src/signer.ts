import { createHash, createHmac, randomBytes } from 'node:crypto';

export interface SignedHeaders {
  'X-Partner-Key': string;
  'X-Partner-Timestamp': string;
  'X-Partner-Nonce': string;
  'X-Partner-Signature': string;
}

export function stringToSign(
  method: string,
  path: string,
  query: string,
  timestamp: string,
  nonce: string,
  body: string,
): string {
  return [
    method.toUpperCase(),
    path,
    query,
    timestamp,
    nonce,
    createHash('sha256').update(body, 'utf8').digest('hex'),
  ].join('\n');
}

export function signature(
  method: string,
  path: string,
  query: string,
  timestamp: string,
  nonce: string,
  body: string,
  apiSecret: string,
): string {
  return createHmac('sha256', apiSecret)
    .update(stringToSign(method, path, query, timestamp, nonce, body), 'utf8')
    .digest('hex');
}

export interface SignOptions {
  query?: string;
  timestamp?: string;
  nonce?: string;
}

export function sign(
  method: string,
  path: string,
  body: string,
  apiKey: string,
  apiSecret: string,
  options: SignOptions = {},
): SignedHeaders {
  const query = options.query ?? '';
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
  const nonce = options.nonce ?? randomBytes(16).toString('hex');

  return {
    'X-Partner-Key': apiKey,
    'X-Partner-Timestamp': timestamp,
    'X-Partner-Nonce': nonce,
    'X-Partner-Signature': signature(method, path, query, timestamp, nonce, body, apiSecret),
  };
}
