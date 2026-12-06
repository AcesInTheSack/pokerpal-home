/**
 * Sign in with Apple / Google: the app sends the provider's ID token, we verify its signature
 * against the provider's public keys, then issue our own long-lived session token.
 * No passwords or sign-up form.
 */
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import { config } from './config';
import { upsertUser, getUser, type User } from './db';

const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const secret = new TextEncoder().encode(config.sessionSecret);

export async function signInWithApple(identityToken: string, fullName: string | null): Promise<User> {
  const { payload } = await jwtVerify(identityToken, appleKeys, { issuer: 'https://appleid.apple.com', audience: config.appleBundleId });
  // Apple sends the name only on the very first sign-in, from the device, not inside the token.
  return upsertUser('apple', String(payload.sub), fullName, (payload.email as string) ?? null);
}

export async function signInWithGoogle(idToken: string): Promise<User> {
  if (!config.googleClientIds.length) throw new Error('Google sign-in is not configured');
  const { payload } = await jwtVerify(idToken, googleKeys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.googleClientIds });
  return upsertUser('google', String(payload.sub), (payload.name as string) ?? null, (payload.email as string) ?? null);
}

/** Local development and automated tests only (DEV_AUTH=1). */
export function signInDev(name: string): User {
  if (!config.devAuth) throw new Error('Dev sign-in is off');
  return upsertUser('dev', name.toLowerCase(), name, null);
}

export async function issueSession(userId: string) {
  return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime('365d').sign(secret);
}

export async function verifySession(token: string | null | undefined): Promise<User | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    return getUser(String(payload.sub)) ?? null;
  } catch {
    return null;
  }
}
