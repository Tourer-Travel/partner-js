import { createHmac, timingSafeEqual } from 'node:crypto';

export type WebhookHeaders =
  | Headers
  | Record<string, string | string[] | undefined | null>;

export interface WebhookVerifyOptions {
  previousSecret?: string;
  tolerance?: number;
  now?: number;
}

function readHeader(headers: WebhookHeaders, name: string): string {
  const wanted = name.toLowerCase();
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return (headers.get(wanted) ?? '').trim();
  }
  for (const [key, value] of Object.entries(headers as Record<string, string | string[] | undefined | null>)) {
    if (key.toLowerCase() === wanted) {
      const first = Array.isArray(value) ? value[0] : value;
      return (first ?? '').trim();
    }
  }
  return '';
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verify(
  rawBody: string | Uint8Array,
  headers: WebhookHeaders,
  secret: string,
  options: WebhookVerifyOptions = {},
): boolean {
  const eventId = readHeader(headers, 'X-Tourer-Event-Id');
  const timestamp = readHeader(headers, 'X-Tourer-Timestamp');
  if (secret === '' || eventId === '' || !/^\d+$/.test(timestamp)) {
    return false;
  }
  const tolerance = options.tolerance ?? 60;
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > tolerance) {
    return false;
  }

  const body = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : Buffer.from(rawBody);
  const prefix = Buffer.from(`${eventId}.${timestamp}.`, 'utf8');
  const signedString = Buffer.concat([prefix, body]);
  const secrets = [secret];
  if (options.previousSecret) {
    secrets.push(options.previousSecret);
  }
  const given = ['X-Tourer-Signature', 'X-Tourer-Signature-Previous']
    .map((name) => readHeader(headers, name))
    .filter((value) => value !== '');

  let ok = false;
  for (const candidateSecret of secrets) {
    const expected = 'sha256=' + createHmac('sha256', candidateSecret).update(signedString).digest('hex');
    for (const value of given) {
      if (safeEqual(expected, value)) {
        ok = true;
      }
    }
  }
  return ok;
}

export const Webhook = { verify };
