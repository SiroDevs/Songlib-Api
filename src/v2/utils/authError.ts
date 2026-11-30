export type AuthErrorCode =
  | 'invalid_email'
  | 'invalid_code'
  | 'too_many_attempts'
  | 'rate_limited'
  | 'send_failed'
  | 'invalid_refresh_token'
  | 'missing_token'
  | 'invalid_token';

// Error carrying an HTTP status and a machine-readable code for clients to localise
export class AuthError extends Error {
  constructor(
    public readonly code: AuthErrorCode,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
