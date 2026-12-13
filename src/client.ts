import { TourerApiError, TourerNetworkError } from './errors.js';
import { sign } from './signer.js';
import type {
  CancelData,
  CheckoutData,
  CheckoutParams,
  Language,
  MinAdvanceData,
  MinAdvanceParams,
  OrderStatusData,
  PaymentData,
  PaymentParams,
  QuoteData,
  QuoteParams,
  SearchData,
  SearchParams,
  UpdateBookingData,
  UpdateBookingParams,
  VehiclesData,
} from './types.js';

export const DEFAULT_BASE_URL = 'https://tourertravel.com/api/partner/v1';

const RETRYABLE_STATUS = [429, 502, 503, 504];
const SAFE_POST_PATHS = ['/search', '/quote'];
const MAX_RETRY_AFTER_SECONDS = 60;

export type FetchLike = (input: string, init: {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface ClientOptions {
  baseUrl?: string;
  timeout?: number;
  maxRetries?: number;
  fetch?: FetchLike;
  sleep?: (milliseconds: number) => Promise<void>;
  clock?: () => string;
  nonceFactory?: () => string;
}

type Query = Record<string, string | number | undefined | null>;

export class Client {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly baseUrl: string;
  private readonly basePath: string;
  private readonly timeout: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly clock: (() => string) | undefined;
  private readonly nonceFactory: (() => string) | undefined;

  constructor(apiKey: string, apiSecret: string, options: ClientOptions = {}) {
    if (!apiKey || !apiSecret) {
      throw new TypeError('apiKey and apiSecret are required');
    }
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.basePath = new URL(this.baseUrl).pathname.replace(/\/+$/, '');
    this.timeout = options.timeout ?? 30000;
    this.maxRetries = Math.max(0, options.maxRetries ?? 2);
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.clock = options.clock;
    this.nonceFactory = options.nonceFactory;
  }

  search(params: SearchParams): Promise<SearchData> {
    return this.request<SearchData>('POST', '/search', {}, params);
  }

  quote(params: QuoteParams): Promise<QuoteData> {
    return this.request<QuoteData>('POST', '/quote', {}, params);
  }

  vehicles(language?: Language): Promise<VehiclesData> {
    return this.request<VehiclesData>('GET', '/vehicles', { language });
  }

  minAdvance(params: MinAdvanceParams): Promise<MinAdvanceData> {
    return this.request<MinAdvanceData>('GET', '/min_advance', {
      from_lat: params.from_lat,
      from_lng: params.from_lng,
      to_lat: params.to_lat,
      to_lng: params.to_lng,
    });
  }

  checkout(params: CheckoutParams, idempotencyKey?: string): Promise<CheckoutData> {
    const headers: Record<string, string> = {};
    if (idempotencyKey !== undefined) {
      headers['X-Idempotency-Key'] = idempotencyKey.slice(0, 128);
    }
    return this.request<CheckoutData>('POST', '/checkout', {}, params, headers);
  }

  payment(params: PaymentParams): Promise<PaymentData> {
    return this.request<PaymentData>('POST', '/payment', {}, params);
  }

  orderStatus(token: string, language?: Language): Promise<OrderStatusData> {
    return this.request<OrderStatusData>('GET', '/order_status', { token, language });
  }

  updateBooking(params: UpdateBookingParams): Promise<UpdateBookingData> {
    return this.request<UpdateBookingData>('PATCH', '/booking', {}, params);
  }

  cancel(orderToken: string, reason?: string): Promise<CancelData> {
    const body: { order_token: string; reason?: string } = { order_token: orderToken };
    if (reason !== undefined) {
      body.reason = reason;
    }
    return this.request<CancelData>('POST', '/cancel', {}, body);
  }

  private async request<T>(
    method: string,
    endpoint: string,
    query: Query = {},
    body?: object,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> {
    const queryString = Object.entries(query)
      .filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== null)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join('&');
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const path = this.basePath + endpoint;
    const url = this.baseUrl + endpoint + (queryString !== '' ? `?${queryString}` : '');
    const retryable = method === 'GET' || (method === 'POST' && SAFE_POST_PATHS.includes(endpoint));
    const maxAttempts = retryable ? this.maxRetries + 1 : 1;

    for (let attempt = 1; ; attempt++) {
      const signOptions: { query: string; timestamp?: string; nonce?: string } = { query: queryString };
      if (this.clock) signOptions.timestamp = this.clock();
      if (this.nonceFactory) signOptions.nonce = this.nonceFactory();
      const headers: Record<string, string> = {
        ...sign(method, path, payload ?? '', this.apiKey, this.apiSecret, signOptions),
        Accept: 'application/json',
      };
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      Object.assign(headers, extraHeaders);

      let response: Awaited<ReturnType<FetchLike>>;
      let text: string;
      try {
        const init: Parameters<FetchLike>[1] = {
          method,
          headers,
          signal: AbortSignal.timeout(this.timeout),
        };
        if (payload !== undefined) init.body = payload;
        response = await this.fetchImpl(url, init);
        text = await response.text();
      } catch (error) {
        if (attempt < maxAttempts) {
          await this.sleep(Math.min(2 ** (attempt - 1), 8) * 1000);
          continue;
        }
        const reason = error instanceof Error ? error.message : String(error);
        throw new TourerNetworkError(`Request failed: ${reason}`, error);
      }

      if (response.status >= 200 && response.status < 300) {
        return this.decodeSuccess<T>(response.status, text);
      }

      if (attempt < maxAttempts && RETRYABLE_STATUS.includes(response.status)) {
        const retryAfter = this.retryAfter(response);
        await this.sleep((retryAfter ?? Math.min(2 ** (attempt - 1), 8)) * 1000);
        continue;
      }

      throw this.buildError(response, text);
    }
  }

  private decodeSuccess<T>(status: number, text: string): T {
    let decoded: unknown;
    try {
      decoded = JSON.parse(text);
    } catch {
      throw new TourerApiError(status, 'Response is not valid JSON', {}, text);
    }
    if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
      throw new TourerApiError(status, 'Response is not valid JSON', {}, text);
    }
    const envelope = decoded as { success?: unknown; data?: unknown; error?: unknown; errors?: unknown };
    if (envelope.success === false) {
      throw new TourerApiError(
        status,
        typeof envelope.error === 'string' ? envelope.error : '',
        isRecord(envelope.errors) ? envelope.errors : {},
        text,
      );
    }
    return (envelope.data ?? {}) as T;
  }

  private buildError(response: { status: number; headers: { get(name: string): string | null } }, text: string): TourerApiError {
    let code = '';
    let details: Record<string, unknown> = {};
    try {
      const decoded: unknown = JSON.parse(text);
      if (isRecord(decoded)) {
        code = typeof decoded.error === 'string' ? decoded.error : '';
        details = isRecord(decoded.errors) ? decoded.errors : {};
      }
    } catch {
      code = '';
    }
    return new TourerApiError(response.status, code, details, text, this.retryAfter(response));
  }

  private retryAfter(response: { headers: { get(name: string): string | null } }): number | null {
    const value = response.headers.get('retry-after');
    return value !== null && /^\d+$/.test(value.trim())
      ? Math.min(Number(value.trim()), MAX_RETRY_AFTER_SECONDS)
      : null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
