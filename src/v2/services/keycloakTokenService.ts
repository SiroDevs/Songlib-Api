import { createPublicKey, verify as verifySignature } from 'crypto';

interface KeycloakJwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  use?: string;
  alg?: string;
}

interface KeycloakDiscovery {
  issuer: string;
  jwks_uri: string;
}

export interface KeycloakClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  nbf?: number;
  email?: string;
  email_verified?: boolean;
  preferred_username?: string;
  name?: string;
  picture?: string;
}

let cachedKeys: { keys: KeycloakJwk[]; expiresAt: number } | null = null;

function configuredIssuer(): string {
  return (process.env.KEYCLOAK_ISSUER_URL ?? '').replace(/\/+$/, '');
}

function parsePart<T>(value: string): T {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
}

async function loadSigningKeys(forceRefresh = false): Promise<KeycloakJwk[]> {
  if (!forceRefresh && cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;

  const issuer = configuredIssuer();
  if (!issuer) throw new Error('Keycloak issuer is not configured');

  const discoveryResponse = await fetch(`${issuer}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!discoveryResponse.ok) throw new Error('Could not load Keycloak discovery document');
  const discovery = await discoveryResponse.json() as KeycloakDiscovery;
  if (discovery.issuer !== issuer || !discovery.jwks_uri) {
    throw new Error('Keycloak discovery document does not match the configured issuer');
  }

  const keysResponse = await fetch(discovery.jwks_uri, { signal: AbortSignal.timeout(10000) });
  if (!keysResponse.ok) throw new Error('Could not load Keycloak signing keys');
  const keysDocument = await keysResponse.json() as { keys?: KeycloakJwk[] };
  const keys = (keysDocument.keys ?? []).filter((key) => key.kty === 'RSA' && key.kid && key.n && key.e);
  if (keys.length === 0) throw new Error('Keycloak did not return RSA signing keys');

  cachedKeys = { keys, expiresAt: Date.now() + 5 * 60 * 1000 };
  return keys;
}

export async function verifyKeycloakAccessToken(token: string): Promise<KeycloakClaims> {
  if (token.length > 32768) throw new Error('Token is too large');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) throw new Error('Malformed token');

  const header = parsePart<{ alg?: string; kid?: string }>(parts[0]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported token signature');

  let keys = await loadSigningKeys();
  let jwk = keys.find((key) => key.kid === header.kid && (!key.use || key.use === 'sig'));
  if (!jwk) {
    keys = await loadSigningKeys(true);
    jwk = keys.find((key) => key.kid === header.kid && (!key.use || key.use === 'sig'));
  }
  if (!jwk) throw new Error('Unknown Keycloak signing key');

  const publicKey = createPublicKey({ key: jwk as unknown as JsonWebKey, format: 'jwk' });
  const isSignatureValid = verifySignature(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    publicKey,
    Buffer.from(parts[2], 'base64url'),
  );
  if (!isSignatureValid) throw new Error('Invalid token signature');

  const claims = parsePart<KeycloakClaims>(parts[1]);
  const expectedAudience = process.env.KEYCLOAK_AUDIENCE;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const now = Math.floor(Date.now() / 1000);
  if (!expectedAudience) throw new Error('Keycloak API audience is not configured');
  if (claims.iss !== configuredIssuer() || !claims.sub || !audiences.includes(expectedAudience)) {
    throw new Error('Token issuer, subject, or audience is invalid');
  }
  if (!Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf && claims.nbf > now)) {
    throw new Error('Token has expired or is not yet valid');
  }
  return claims;
}
