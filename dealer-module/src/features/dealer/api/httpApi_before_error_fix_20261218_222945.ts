
import {
  ApiError,
  type ApiErrorCode,
  type ApprovedOffer,
  type Bid,
  type BidWithPool,
  type Dealer,
  type DealerDocument,
  type DealerApi,
  type Pool,
  type PoolFilter,
  type PurchaseInput,
  type PurchaseSummary,
  type RegisterInput,
  type RegistrationSettings,
  type SubmitBidInput,
} from '../types';

export interface HttpApiOptions {
  /** Where the REST API lives. Same-origin by default so the session cookie works without CORS. */
  baseUrl?: string;

  /** Injectable for tests (Node has no cookie jar, so tests wrap fetch). */
  fetchImpl?: typeof fetch;

  /** Called when a protected request comes back 401 (session expired or signed out elsewhere). */
  onUnauthorized?: () => void;
}

const KNOWN_CODES = new Set<ApiErrorCode>([
  'invalid_credentials',
  'email_taken',
  'registration_disabled',
  'not_found',
  'not_verified',
  'pool_closed',
  'already_bid',
  'bid_immutable',
  'invalid_bid',
  'invalid_input',
  'invalid_code',
  'too_many_attempts',
  'offer_expired',
  'already_confirmed',
  'duplicate_transaction',
  'amount_mismatch',
  'unauthorized',
  'forbidden',
  'conflict',
  'server_error',
  'network',
]);

function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 422) return 'invalid_input';
  if (status === 429) return 'too_many_attempts';

  return 'server_error';
}

/**
 * Real-backend implementation of DealerApi.
 *
 * Authentication uses an httpOnly session cookie.
 * Every state-changing request carries X-Requested-With for CSRF protection.
 */
export function createHttpApi(options: HttpApiOptions = {}): DealerApi {
  const baseUrl = (options.baseUrl ?? '/api/v1').replace(/\/$/, '');

  const doFetch =
    options.fetchImpl ??
    ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    opts: { quiet401?: boolean } = {},
  ): Promise<T> {
    let response: Response;

    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'bulkbuy',
          ...(body !== undefined
            ? { 'Content-Type': 'application/json' }
            : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(
        'network',
        'Could not reach the server. Check your connection and try again.',
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    let payload: unknown = null;

    try {
      payload = await response.json();
    } catch {
      // Non-JSON response: use a generic error below.
    }

    if (response.ok) {
      return payload as T;
    }

    // Supports both direct API errors and FastAPI HTTPException responses.
    // Direct format:  { code, message, fields }
    // FastAPI format:  { detail: { code, message, fields } }
    const errorBody = (payload ?? {}) as {
      code?: string;
      message?: string;
      fields?: Record<string, string>;
      detail?: unknown;
    };

    const nestedDetail =
      typeof errorBody.detail === 'object' &&
        errorBody.detail !== null
        ? (errorBody.detail as {
          code?: string;
          message?: string;
          fields?: Record<string, string>;
        })
        : undefined;

    const err =
      errorBody.code || errorBody.message || errorBody.fields
        ? errorBody
        : nestedDetail ?? errorBody;

    const code = KNOWN_CODES.has(err.code as ApiErrorCode)
      ? (err.code as ApiErrorCode)
      : codeFromStatus(response.status);

    if (response.status === 401 && !opts.quiet401) {
      options.onUnauthorized?.();
    }

    throw new ApiError(
      code,
      err.message ?? 'Something went wrong. Try again.',
      err.fields,
    );
  }

  const asDealer = (raw: Dealer & { role?: string }): Dealer => {
    const { role: _role, ...dealer } = raw;
    void _role;
    return dealer;
  };

  return {
    async uploadDocument(file: File): Promise<DealerDocument> {
      let response: Response;
      const form = new FormData();
      form.append('file', file);

      try {
        response = await doFetch(`${baseUrl}/dealer/documents`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'X-Requested-With': 'bulkbuy',
          },
          body: form,
        });
      } catch {
        throw new ApiError('network', 'Could not upload the document. Check your connection.');
      }

      let payload: any = null;
      try {
        payload = await response.json();
      } catch {
        // Use the generic error below.
      }

      if (!response.ok) {
        const detail = payload?.detail;
        const message =
          typeof detail === 'object' && detail !== null
            ? detail.message
            : typeof detail === 'string'
              ? detail
              : 'Document upload failed. Please try again.';
        throw new ApiError(codeFromStatus(response.status), message);
      }

      return payload as DealerDocument;
    },

    async register(input: RegisterInput): Promise<Dealer> {
      return asDealer(
        await request('POST', '/auth/register-dealer', input),
      );
    },

    async login(email: string, password: string): Promise<Dealer> {
      const user = await request<Dealer & { role?: string }>(
        'POST',
        '/auth/login',
        { email, password },
        { quiet401: true },
      );

      if (user.role && user.role !== 'dealer') {
        await request(
          'POST',
          '/auth/logout',
          undefined,
          { quiet401: true },
        ).catch(() => undefined);

        throw new ApiError(
          'invalid_credentials',
          'Email or password is incorrect.',
        );
      }

      return asDealer(user);
    },

    async getDealer(id: string): Promise<Dealer> {
      const me = await request<Dealer>('GET', '/auth/me');

      if (me.id !== id) {
        throw new ApiError('not_found', 'Dealer not found.');
      }

      return asDealer(me);
    },

    async getSession(): Promise<Dealer | null> {
      try {
        const me = await request<Dealer & { role?: string }>(
          'GET',
          '/auth/me',
          undefined,
          { quiet401: true },
        );

        return me.role && me.role !== 'dealer'
          ? null
          : asDealer(me);
      } catch (err) {
        if (
          err instanceof ApiError &&
          err.code === 'unauthorized'
        ) {
          return null;
        }

        throw err;
      }
    },

    async logout(): Promise<void> {
      await request(
        'POST',
        '/auth/logout',
        undefined,
        { quiet401: true },
      ).catch((err: unknown) => {
        if (
          !(err instanceof ApiError) ||
          err.code !== 'unauthorized'
        ) {
          throw err;
        }
      });
    },

    getRegistrationSettings: (): Promise<RegistrationSettings> =>
      request('GET', '/public/settings'),

    listPools(filter: PoolFilter = {}): Promise<Pool[]> {
      const q = new URLSearchParams();

      if (filter.category) {
        q.set('category', filter.category);
      }

      if (filter.city) {
        q.set('city', filter.city);
      }

      const qs = q.toString();

      return request(
        'GET',
        `/dealer/pools${qs ? `?${qs}` : ''}`,
      );
    },

    getPool: (id: string): Promise<Pool> =>
      request(
        'GET',
        `/dealer/pools/${encodeURIComponent(id)}`,
      ),

    // The dealerId argument is ignored.
    // The server identifies the dealer from the authenticated session.
    listMyBids: (): Promise<BidWithPool[]> =>
      request('GET', '/dealer/bids'),

    submitBid(
      _dealerId: string,
      poolId: string,
      input: SubmitBidInput,
    ): Promise<Bid> {
      return request(
        'POST',
        `/dealer/pools/${encodeURIComponent(poolId)}/bids`,
        {
          prices: input.prices,
          stockConfirmed: input.stockConfirmed,
        },
      );
    },

    verifyCode: (code: string): Promise<ApprovedOffer> =>
      request('POST', '/dealer/verify-code', { code }),

    getOffer: (offerId: string): Promise<ApprovedOffer> =>
      request(
        'GET',
        `/dealer/offers/${encodeURIComponent(offerId)}`,
      ),

    confirmPurchase(
      offerId: string,
      input: PurchaseInput,
    ): Promise<PurchaseSummary> {
      return request(
        'POST',
        `/dealer/offers/${encodeURIComponent(offerId)}/purchase`,
        input,
      );
    },
  };
}
