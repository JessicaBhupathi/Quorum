import { describe, expect, it, vi } from 'vitest';
import { createHttpApi } from '../api/httpApi';

function stub(responses: Array<{ status?: number; body?: unknown; throws?: boolean }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const queue = [...responses];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = queue.shift() ?? { status: 200, body: {} };
    if (next.throws) throw new TypeError('Failed to fetch');
    const status = next.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(next.body ?? {}), {
      status, headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}
const headersOf = (call: { init: RequestInit }) => call.init.headers as Record<string, string>;

describe('createHttpApi requests', () => {
  it('sends credentials, the CSRF header and JSON for mutations', async () => {
    const { fetchImpl, calls } = stub([{ body: { id: 'dealer-b', role: 'dealer' } }]);
    const api = createHttpApi({ baseUrl: '/api/v1/', fetchImpl });
    const dealer = await api.login('dealer-b@demo.in', 'DemoPass123!');
    expect(calls[0].url).toBe('/api/v1/auth/login');
    expect(calls[0].init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(headersOf(calls[0])['X-Requested-With']).toBe('bulkbuy');
    expect(headersOf(calls[0])['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ email: 'dealer-b@demo.in', password: 'DemoPass123!' });
    expect('role' in dealer).toBe(false);
  });

  it('builds query strings, encodes ids and ignores the dealerId argument', async () => {
    const { fetchImpl, calls } = stub([{ body: [] }, { body: {} }, { body: [] }, { body: {} }]);
    const api = createHttpApi({ baseUrl: '/api/v1', fetchImpl });
    await api.listPools({ category: 'Car', city: 'Navi Mumbai' });
    await api.getPool('a/b');
    await api.listMyBids('someone-elses-id');
    await api.submitBid('someone-elses-id', 'p-1', { prices: { 5: 4, 10: 3, 15: 2, 20: 1 }, stockConfirmed: true });
    expect(calls[0].url).toBe('/api/v1/dealer/pools?category=Car&city=Navi+Mumbai');
    expect(calls[1].url).toBe('/api/v1/dealer/pools/a%2Fb');
    expect(calls[2].url).toBe('/api/v1/dealer/bids');
    expect(calls[3].url).toBe('/api/v1/dealer/pools/p-1/bids');
    expect(JSON.parse(calls[3].init.body as string)).toEqual({ prices: { '5': 4, '10': 3, '15': 2, '20': 1 }, stockConfirmed: true });
    expect(calls.some((c) => c.url.includes('someone-elses-id'))).toBe(false);
  });

  it('maps the purchase, verify and offer calls to their endpoints', async () => {
    const { fetchImpl, calls } = stub([{ body: {} }, { body: {} }, { body: {}, status: 201 }]);
    const api = createHttpApi({ fetchImpl });
    await api.verifyCode('BB-7K2Q-41');
    await api.getOffer('o-1');
    await api.confirmPurchase('o-1', { transactionRef: 'T-12345', invoiceNumber: 'I-1', amount: 5, purchaseDate: '2026-12-01', productDetail: 'abc' });
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ['POST', '/api/v1/dealer/verify-code'], ['GET', '/api/v1/dealer/offers/o-1'], ['POST', '/api/v1/dealer/offers/o-1/purchase'],
    ]);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ code: 'BB-7K2Q-41' });
  });
});

describe('createHttpApi errors', () => {
  it('turns server error bodies into ApiError with code, message and fields', async () => {
    const { fetchImpl } = stub([{ status: 422, body: { code: 'invalid_bid', message: 'Bad prices', fields: { '20': 'Too high' } } }]);
    const err = await createHttpApi({ fetchImpl }).submitBid('x', 'p', { prices: { 5: 1, 10: 1, 15: 1, 20: 1 }, stockConfirmed: true }).catch((e) => e);
    expect(err).toMatchObject({ name: 'ApiError', code: 'invalid_bid', message: 'Bad prices', fields: { '20': 'Too high' } });
  });

  it.each([[401, 'unauthorized'], [403, 'forbidden'], [404, 'not_found'], [409, 'conflict'], [422, 'invalid_input'], [429, 'too_many_attempts'], [500, 'server_error'], [502, 'server_error']])(
    'maps a bare %i to %s', async (status, code) => {
      const { fetchImpl } = stub([{ status, body: {} }]);
      await expect(createHttpApi({ fetchImpl }).listPools()).rejects.toMatchObject({ code });
    });

  it('ignores unknown server codes and uses the status instead', async () => {
    const { fetchImpl } = stub([{ status: 404, body: { code: 'something_new', message: 'Nope' } }]);
    await expect(createHttpApi({ fetchImpl }).getPool('x')).rejects.toMatchObject({ code: 'not_found', message: 'Nope' });
  });

  it('survives a non-JSON error body', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })) as unknown as typeof fetch;
    await expect(createHttpApi({ fetchImpl }).listPools()).rejects.toMatchObject({ code: 'server_error', message: 'Something went wrong. Try again.' });
  });

  it('reports a network failure clearly', async () => {
    const { fetchImpl } = stub([{ throws: true }]);
    await expect(createHttpApi({ fetchImpl }).listPools()).rejects.toMatchObject({ code: 'network', message: expect.stringMatching(/reach the server/) });
  });
});

describe('createHttpApi sessions', () => {
  it('tells the app to sign out on 401 from a protected call, but not from login or getSession', async () => {
    const onUnauthorized = vi.fn();
    const { fetchImpl } = stub([{ status: 401, body: {} }, { status: 401, body: { code: 'invalid_credentials', message: 'x' } }, { status: 401, body: {} }]);
    const api = createHttpApi({ fetchImpl, onUnauthorized });
    await expect(api.listPools()).rejects.toMatchObject({ code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    await expect(api.login('a@b.in', 'x')).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(await api.getSession()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('getSession returns the dealer, and null for an admin session', async () => {
    const { fetchImpl } = stub([{ body: { id: 'dealer-b', role: 'dealer' } }, { body: { id: 'admin', role: 'admin' } }]);
    const api = createHttpApi({ fetchImpl });
    expect(await api.getSession()).toMatchObject({ id: 'dealer-b' });
    expect(await api.getSession()).toBeNull();
  });

  it('refuses an admin login and signs that session back out', async () => {
    const { fetchImpl, calls } = stub([{ body: { id: 'admin', role: 'admin' } }, { status: 204 }]);
    await expect(createHttpApi({ fetchImpl }).login('admin@demo.in', 'DemoPass123!')).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(calls[1].url).toMatch(/auth\/logout$/);
  });

  it('logout tolerates an already-expired session', async () => {
    const { fetchImpl } = stub([{ status: 401, body: {} }]);
    await expect(createHttpApi({ fetchImpl }).logout()).resolves.toBeUndefined();
  });

  it('getDealer only returns the signed-in dealer', async () => {
    const { fetchImpl } = stub([{ body: { id: 'dealer-b', role: 'dealer' } }, { body: { id: 'dealer-b', role: 'dealer' } }]);
    const api = createHttpApi({ fetchImpl });
    expect((await api.getDealer('dealer-b')).id).toBe('dealer-b');
    await expect(api.getDealer('dealer-a')).rejects.toMatchObject({ code: 'not_found' });
  });
});
