'use client';
import { useEffect, useState } from 'react';
import { LogIn, X } from 'lucide-react';
import { cn, ui } from './ui';

type Provider = { id: string; name: string; type: string };

/** Auth.js only accepts sign-in and sign-out as form posts carrying its CSRF token. */
export async function authPost(path: string, fields: Record<string, string> = {}) {
  const { csrfToken } = (await (await fetch('/api/auth/csrf')).json()) as { csrfToken: string };
  const form = document.createElement('form');
  form.method = 'post';
  form.action = path;
  for (const [name, value] of Object.entries({ ...fields, csrfToken })) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

const errors: Record<string, string> = {
  AccessDenied: 'This account is not allowed to sign in to DuckWatch.',
  Configuration: 'Sign-in is not configured on the server yet.',
  OAuthAccountNotLinked: 'This email is already used with another sign-in method.',
};

/** Sign in or create an account: the first sign-in with a provider creates the DuckWatch account. */
export default function SignInDialog({ error, onClose }: { error?: string; onClose: () => void }) {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    fetch('/api/auth/providers')
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, Provider>>) : {}))
      .then((p) => setProviders(Object.values(p)))
      .catch(() => setProviders([]));
  }, []);

  const signIn = (p: Provider) => {
    setBusy(p.id);
    const callbackUrl = location.pathname + location.search;
    // OAuth providers start at /signin/<id>; the credentials (local development) provider posts straight to its callback.
    authPost(p.type === 'credentials' ? `/api/auth/callback/${p.id}` : `/api/auth/signin/${p.id}`, { callbackUrl });
  };

  return (
    <div className={ui.modalBackdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className={cn(ui.modal, 'w-[420px]')} role="dialog" aria-modal="true" aria-labelledby="signin-title">
        <button className={ui.modalClose} aria-label="Close dialog" onClick={onClose}>
          <X size={21} />
        </button>
        <p className={ui.eyebrow}>DUCKWATCH ACCOUNT</p>
        <h2 id="signin-title" className="mb-2">
          Sign in or create an account
        </h2>
        <p className="mt-0 mb-5 text-[13px] leading-[1.65] text-ink-2">
          Prices are free to browse. An account lets you save watches, favourites and price records, and import or
          export them. Signing in for the first time creates your account; only your email and name are stored.
        </p>
        {error && (
          <p role="alert" className={cn(ui.notice, ui.noticeError, 'mb-4')}>
            {errors[error] || 'Sign-in failed. Please try again.'}
          </p>
        )}
        <div className="flex flex-col gap-2.5">
          {providers === null ? (
            <span className={cn(ui.skeletonLine, 'h-10 rounded-full')} aria-label="Loading sign-in options" />
          ) : providers.length ? (
            providers.map((p) => (
              <button
                key={p.id}
                className={cn(p.type === 'credentials' ? ui.secondary : ui.primary, 'w-full')}
                disabled={Boolean(busy)}
                onClick={() => signIn(p)}
              >
                <LogIn size={16} />
                {busy === p.id ? 'Redirecting…' : p.type === 'credentials' ? p.name : `Continue with ${p.name}`}
              </button>
            ))
          ) : (
            <p className={ui.fine}>Sign-in is not available right now.</p>
          )}
        </div>
        {import.meta.env.DEV && providers?.every((p) => p.type === 'credentials') && (
          <p className={cn(ui.fine, 'mt-4 mb-0')}>
            GitHub and Google sign-in appear here once AUTH_GITHUB_ID / AUTH_GOOGLE_ID and their secrets are set in
            .dev.vars (see README).
          </p>
        )}
      </section>
    </div>
  );
}
