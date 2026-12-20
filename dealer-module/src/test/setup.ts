
import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { beforeEach } from 'vitest';
import { mockConfig, resetMockDb } from '../features/dealer/api/mockApi';

Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
});

// Simulate reduced-motion preference in tests.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  configurable: true,
  value: (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetMockDb();
  mockConfig.delayMs = 0;
  mockConfig.requireSession = false;
});
