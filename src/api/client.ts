import Constants from 'expo-constants';
import { supabase } from '@/lib/supabase';
import { friendlyMessage } from '@/lib/friendlyError';
import { noteAccountHoldResponse } from '@/lib/accountHold';

export const BASE = (Constants.expoConfig?.extra?.apiBaseUrl as string) ?? 'https://www.nabbitmarketplace.com';

export class ApiError extends Error {
  status: number;
  code: string;
  body: unknown;

  constructor(message: string, status: number, code: string, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/** Exported so screens that need a raw fetch (e.g. submit lead with duplicate handling) can share the same auth token logic. */
export async function authHeaders(): Promise<Record<string, string>> {
  let { data: { session } } = await supabase.auth.getSession();
  const expiresAtMs = (session?.expires_at ?? 0) * 1000;
  if (session && expiresAtMs < Date.now() + 30_000) {
    try {
      const { data } = await supabase.auth.refreshSession();
      if (data.session) session = data.session;
    } catch { /* keep the old token — server 401 will surface it */ }
  }
  const token = session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function request<T>(path: string, opts?: RequestInit): Promise<T> {
  const headers = await authHeaders();
  const method = (opts?.method ?? 'GET').toUpperCase();
  if (method === 'GET') {
    path += (path.includes('?') ? '&' : '?') + `_t=${Date.now()}`;
  }
  const doFetch = (hdrs: Record<string, string>) => fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      ...hdrs,
      ...opts?.headers,
      'Cache-Control': 'no-cache',
      Pragma:          'no-cache',
    },
  });

  let res = await doFetch(headers);

  if (res.status === 401 && headers.Authorization) {
    try {
      const { data } = await supabase.auth.refreshSession();
      if (data.session?.access_token) {
        res = await doFetch({ ...headers, Authorization: `Bearer ${data.session.access_token}` });
      }
    } catch { /* fall through to the error below */ }
  }

  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const code = typeof body?.error === 'string' ? body.error : `http_${res.status}`;
    noteAccountHoldResponse(res.status, String(code));
    const msg = body?.error
      ?? body?.detail
      ?? body?.message
      ?? (res.status >= 500
        ? 'Connection problem — please try again in a moment.'
        : `Request failed (${res.status})`);
    throw new ApiError(friendlyMessage(String(msg), 'Please try again.'), res.status, String(code), body);
  }
  return body as T;
}

/** Like request(), but returns null on 404 so assumed endpoints can fall back. */
export async function requestOptional<T>(path: string, opts?: RequestInit): Promise<T | null> {
  try {
    return await request<T>(path, opts);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return null;
    throw e;
  }
}
