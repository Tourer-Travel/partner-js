export class TourerApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly rawBody: string;
  readonly retryAfter: number | null;

  constructor(
    status: number,
    code: string,
    details: Record<string, unknown> = {},
    rawBody = '',
    retryAfter: number | null = null,
  ) {
    super(code !== '' ? code : `HTTP ${status}`);
    this.name = 'TourerApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.rawBody = rawBody;
    this.retryAfter = retryAfter;
  }
}

export class TourerNetworkError extends Error {
  readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'TourerNetworkError';
    this.cause = cause;
  }
}
