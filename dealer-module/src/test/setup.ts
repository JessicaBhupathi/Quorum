import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { beforeEach } from 'vitest';
import { mockConfig, resetMockDb } from '../features/dealer/api/mockApi';

// jsdom has no SubtleCrypto; Node's WebCrypto is API compatible.
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetMockDb();
  mockConfig.delayMs = 0;
  // The original 73 tests call the mock without signing in; the contract and Day 2 suites turn this on.
  mockConfig.requireSession = false;
});
