import type { DealerApi } from '../types';
import { mockApi } from './mockApi';

/**
 * The single place the dealer screens get their data from.
 * Merge day: replace `mockApi` with the HTTP client that implements the same DealerApi.
 */
export const api: DealerApi = mockApi;
