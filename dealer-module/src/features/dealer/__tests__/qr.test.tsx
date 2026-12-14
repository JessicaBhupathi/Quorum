import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockConfig } from '../api/mockApi';
import { heading, renderAt, signedInAs } from './utils';

const readyStateDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState');
const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] };

function installCamera(getUserMedia: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(getUserMedia) } });
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
}
function installDetector(rawValues: string[]) {
  let call = 0;
  (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class {
    async detect() {
      const rawValue = rawValues[Math.min(call++, rawValues.length - 1)];
      return rawValue ? [{ rawValue }] : [];
    }
  };
}

beforeEach(() => {
  mockConfig.requireSession = true;
  track.stop.mockClear();
  signedInAs('dealer-b');
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(window, 'BarcodeDetector');
  if (readyStateDescriptor) Object.defineProperty(HTMLMediaElement.prototype, 'readyState', readyStateDescriptor);
});

describe('camera QR scanning', () => {
  it('offers manual entry when the browser has no camera API', async () => {
    renderAt('/dealer/verify');
    expect(await screen.findByText(/Camera scanning is not available/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start camera' })).not.toBeInTheDocument();
  });

  it('does not touch the camera until the dealer asks', async () => {
    installCamera(async () => stream);
    renderAt('/dealer/verify');
    expect(await screen.findByRole('button', { name: 'Start camera' })).toBeInTheDocument();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByText('Camera is off')).toBeInTheDocument();
  });

  it('explains a denied camera permission and keeps manual entry usable', async () => {
    const user = userEvent.setup();
    installCamera(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/permission was denied/);
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeEnabled(); // can retry after allowing
    await user.click(screen.getByRole('button', { name: 'Enter code' }));
    expect(screen.getByLabelText('Deal code')).toBeInTheDocument();
  });

  it.each([
    ['NotFoundError', /No camera was found/],
    ['NotReadableError', /in use by another app/],
    ['AbortError', /Could not start the camera/],
  ])('handles %s', async (name, message) => {
    const user = userEvent.setup();
    installCamera(async () => {
      throw new DOMException('x', name);
    });
    renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('scans a QR code, releases the camera and opens the buyer\'s offer', async () => {
    const user = userEvent.setup();
    installCamera(async () => stream);
    installDetector(['bulkbuy://deal/BB-7K2Q-41']);
    renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await heading('Approved offer')).toBeInTheDocument();
    expect(screen.getByText(/Offer OF-1001 for Priya S\./)).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalled();
  });

  it('ignores a QR code that is not a BulkBuy deal code and keeps scanning', async () => {
    const user = userEvent.setup();
    installCamera(async () => stream);
    installDetector(['https://example.com/menu']);
    renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a BulkBuy deal code/);
    expect(screen.getByRole('button', { name: 'Stop camera' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Approved offer' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stop camera' }));
    expect(track.stop).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeInTheDocument();
  });

  it('shows the same invalid-code message for a scanned unknown code', async () => {
    const user = userEvent.setup();
    installCamera(async () => stream);
    installDetector(['BB-NONE-00']);
    renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not valid/);
    await waitFor(() => expect(track.stop).toHaveBeenCalled());
  });

  it('releases the camera when the dealer leaves the page', async () => {
    const user = userEvent.setup();
    installCamera(async () => stream);
    installDetector([]);
    const view = renderAt('/dealer/verify');
    await user.click(await screen.findByRole('button', { name: 'Start camera' }));
    expect(await screen.findByRole('button', { name: 'Stop camera' })).toBeInTheDocument();
    view.unmount();
    expect(track.stop).toHaveBeenCalled();
  });
});
