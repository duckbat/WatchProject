import { Auth, type AuthConfig } from '@auth/core';
import { getToken } from '@auth/core/jwt';
import Credentials from '@auth/core/providers/credentials';
import GitHub from '@auth/core/providers/github';
import Google from '@auth/core/providers/google';
import type { Provider } from '@auth/core/providers';
import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';

export type SessionUser = {
  /** Stable owner id for records: `<provider>:<provider account id>`, e.g. `github:123456`. */
  userId: string;
  email: string;
  fullName: string | null;
  displayName: string;
};

export const AUTH_BASE_PATH = '/api/auth';
// Secure (__Secure-) cookies everywhere except the Vite dev server; browsers accept them on http://localhost too.
const secureCookie = !import.meta.env.DEV;

/** AUTH_SECRET, or a fixed one for `npm run dev` only, so local sign-in works without setting it. */
const authSecret = () => env.AUTH_SECRET || (import.meta.env.DEV ? 'duckwatch-local-development-only' : undefined);

const allowedEmails = () =>
  (env.AUTH_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

function providers(): Provider[] {
  const list: Provider[] = [];
  if (env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET)
    list.push(GitHub({ clientId: env.AUTH_GITHUB_ID, clientSecret: env.AUTH_GITHUB_SECRET }));
  if (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET)
    list.push(Google({ clientId: env.AUTH_GOOGLE_ID, clientSecret: env.AUTH_GOOGLE_SECRET }));
  // One-click local account for `npm run dev`; import.meta.env.DEV is false in every production build.
  if (import.meta.env.DEV)
    list.push(
      Credentials({
        id: 'dev',
        name: 'Local development account',
        credentials: {},
        authorize: () => ({ id: 'local', email: 'dev@localhost', name: 'Local developer' }),
      }),
    );
  return list;
}

export function authConfig(): AuthConfig {
  return {
    basePath: AUTH_BASE_PATH,
    secret: authSecret(),
    trustHost: true,
    // Sign-in and its errors open the in-app dialog (components/sign-in.tsx) instead of Auth.js's own pages.
    pages: { signIn: '/?signin=1', error: '/?signin=1' },
    useSecureCookies: secureCookie,
    session: { strategy: 'jwt' },
    providers: providers(),
    callbacks: {
      signIn({ user, account }) {
        const allowed = allowedEmails();
        if (!allowed.length || account?.provider === 'dev') return true;
        return Boolean(user.email && allowed.includes(user.email.toLowerCase()));
      },
      jwt({ token, account }) {
        if (account) token.owner = `${account.provider}:${account.providerAccountId}`;
        return token;
      },
    },
  };
}

/** Handles every /api/auth/* request (sign-in pages, OAuth callbacks, session, sign-out). */
export const handleAuth = (req: Request) => Auth(req, authConfig());

/** The signed-in user of the current request, or null. */
export async function currentUser(): Promise<SessionUser | null> {
  const secret = authSecret();
  if (!secret) return null;
  const token = await getToken({
    req: { headers: await headers() },
    secret,
    secureCookie,
  }).catch(() => null);
  if (!token || typeof token.owner !== 'string' || typeof token.email !== 'string') return null;
  const fullName = typeof token.name === 'string' && token.name ? token.name : null;
  return { userId: token.owner, email: token.email, fullName, displayName: fullName ?? token.email };
}
