import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockConfig } from '../api/mockApi';
import { heading, renderAt, signedInAs } from './utils';

vi.mock('jsqr', () => ({ default: vi.fn(() => ({ data: 'https://bulkbuy.example/d/BB-9M4R-52' })) }));

const readyStateDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState');
const track = { stop: vi.fn() };

beforeEach(() => {
  mockConfig.requireSession = true;
  signedInAs('dealer-b');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  })) as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  if (readyStateDescriptor) Object.defineProperty(HTMLMediaElement.prototype, 'readyState', readyStateDescriptor);
});

describe('QR scanning without the browser BarcodeDetector (jsQR fallback)', () => {
  it('decodes frames with jsQR and opens the offer', async () => {
    const user = userEvent.setup();
    renderAt('/dealer/verify');
    await user.click(await (await import('@testing-library/react')).screen.findByRole('button', { name: 'Start camera' }));
    expect(await heading('Approved offer')).toBeInTheDocument();
    expect((await import('@testing-library/react')).screen.getByText(/Offer OF-1002 for Rahul V\./)).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalled();
  });
});
