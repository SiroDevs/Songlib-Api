const MIN_SECRET_LENGTH = 32;

// Reads a required environment variable or throws
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

// Returns the secret used to sign tokens and hash sign-in codes
export function getAuthSecret(): string {
  const secret = requireEnv('AUTH_JWT_SECRET');
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`AUTH_JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  return secret;
}

// Returns the app name shown in sign-in emails
export function getAppName(): string {
  return process.env.APP_NAME || 'SongLib';
}
