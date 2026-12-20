/**
 * Runs the same contract against the real reference backend. Skipped unless BULKBUY_API_URL is set:
 *   BULKBUY_ENV=test uvicorn app.main:app --port 8000      (in dealer-api-reference/)
 *   BULKBUY_API_URL=http://localhost:8000 npm test
 */
import { describe, expect, it, vi } from 'vitest';
import { createHttpApi } from '../api/httpApi';
import { ApiError } from '../types';
import { runDealerApiContract } from './contract';

const URL_BASE = process.env.BULKBUY_API_URL;
const API = `${URL_BASE}/api/v1`;

/** Node has no cookie jar, so this wrapper plays the browser's role for one "browser". */
function cookieFetch(): typeof fetch {
  let cookie = '';
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('Cookie', cookie);
    const response = await fetch(input, { ...init, headers });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [name, ...rest] = pair.split('=');
      const value = rest.join('=');
      cookie = !value || /max-age=0/i.test(line) ? '' : `${name}=${value}`;
    }
    return response;
  };
}

async function adminCall(method: string, path: string, body?: unknown): Promise<void> {
  const jar = cookieFetch();
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'bulkbuy' };
  const login = await jar(`${API}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email: 'admin@demo.in', password: 'DemoPass123!' }) });
  expect(login.status).toBe(200);
  const res = await jar(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  expect(res.ok).toBe(true);
}

const reset = async () => {
  const res = await fetch(`${API}/dev/reset`, { method: 'POST', headers: { 'X-Requested-With': 'bulkbuy' } });
  expect(res.status).toBe(200);
};

describe.skipIf(!URL_BASE)('real backend over HTTP', () => {
  let api = createHttpApi({ baseUrl: API, fetchImpl: cookieFetch() });
  runDealerApiContract('reference backend (SQLite)', () => ({
    get api() {
      return api;
    },
    admin: {
      setRegistrationEnabled: (enabled: boolean) => adminCall('PATCH', '/admin/settings', { dealerRegistrationEnabled: enabled }),
      verifyDealer: (id: string) => adminCall('POST', `/admin/dealers/${id}/verify`),
    },
    reset: async () => {
      await reset();
      api = createHttpApi({ baseUrl: API, fetchImpl: cookieFetch() }); // a fresh browser with an empty cookie jar
    },
  } as never));

  describe('things only a real server can prove', () => {
    const login = async (email: string, jar = cookieFetch()) => {
      const client = createHttpApi({ baseUrl: API, fetchImpl: jar });
      await client.login(email, 'DemoPass123!');
      return { client, jar };
    };
    const raw = (jar: typeof fetch, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
      jar(`${API}${path}`, {
        method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bulkbuy', ...extra },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    it('data saved by one browser is visible from a brand-new browser (persisted in the database)', async () => {
      await reset();
      const first = await login('dealer-b@demo.in');
      const bid = await first.client.submitBid('dealer-b', 'p-ac-blr', { prices: { 5: 58000, 10: 55800, 15: 53400, 20: 51000 }, stockConfirmed: true });
      const second = await login('dealer-b@demo.in'); // different cookie jar, new session
      expect((await second.client.listMyBids('dealer-b')).map((b) => b.id)).toContain(bid.id);
    });

    it('submitted bids cannot be edited or withdrawn through the API', async () => {
      await reset();
      const { client, jar } = await login('dealer-b@demo.in');
      const bid = await client.submitBid('dealer-b', 'p-ac-blr', { prices: { 5: 58000, 10: 55800, 15: 53400, 20: 51000 }, stockConfirmed: true });
      for (const method of ['PUT', 'PATCH', 'DELETE']) {
        const res = await raw(jar, method, `/dealer/bids/${bid.id}`, { prices: { 5: 1, 10: 1, 15: 1, 20: 1 } });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe('bid_immutable');
      }
      const unchanged = (await client.listMyBids('dealer-b')).find((b) => b.id === bid.id)!;
      expect(unchanged.tiers.map((t) => t.price)).toEqual([58000, 55800, 53400, 51000]);
    });

    it('rejects state-changing requests without the CSRF header', async () => {
      const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'dealer-b@demo.in', password: 'DemoPass123!' }) });
      expect(res.status).toBe(403);
    });

    it('sets an httpOnly cookie and no token ever appears in a response body', async () => {
      await reset();
      const res = await raw(fetch, 'POST', '/auth/login', { email: 'dealer-b@demo.in', password: 'DemoPass123!' });
      const cookie = res.headers.getSetCookie().join(';').toLowerCase();
      expect(cookie).toContain('httponly');
      expect(JSON.stringify(await res.json())).not.toMatch(/token|bb_session/i);
    });

    it('calls onUnauthorized when a protected request is made without a session', async () => {
      const spy = vi.fn();
      const client = createHttpApi({ baseUrl: API, fetchImpl: cookieFetch(), onUnauthorized: spy });
      await expect(client.listPools()).rejects.toMatchObject({ code: 'unauthorized' });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(await client.getSession()).toBeNull(); // asking "am I signed in?" is not an error
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('admin accounts cannot sign in to the dealer portal', async () => {
      const client = createHttpApi({ baseUrl: API, fetchImpl: cookieFetch() });
      await expect(client.login('admin@demo.in', 'DemoPass123!')).rejects.toBeInstanceOf(ApiError);
      expect(await client.getSession()).toBeNull();
    });
  });
});
