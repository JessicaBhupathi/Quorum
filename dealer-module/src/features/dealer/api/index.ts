import type { DealerApi } from '../types';
import { createHttpApi } from './httpApi';
import { mockApi } from './mockApi';

let unauthorizedHandler: (() => void) | null = null;

/** The auth provider registers a handler so an expired server session signs the dealer out cleanly. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * The single place the dealer screens get their data from.
 *   VITE_API_MODE=mock (default)  browser sample data, no server needed
 *   VITE_API_MODE=http            the real REST backend at VITE_API_BASE_URL (default /api/v1)
 */
export const API_MODE: 'mock' | 'http' = import.meta.env.MODE === 'test' ? 'mock' : import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock';

export const api: DealerApi =
  API_MODE === 'http'
    ? createHttpApi({
        baseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1',
        onUnauthorized: () => unauthorizedHandler?.(),
      })
    : mockApi;
