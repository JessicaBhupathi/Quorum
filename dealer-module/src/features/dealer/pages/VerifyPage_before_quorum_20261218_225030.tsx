import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { Field } from '../components/Field';
import { QrScanner } from '../components/QrScanner';
import { isValidDealCode } from '../lib/validation';
import { paths } from '../routes';
import { ApiError } from '../types';

type Mode = 'scan' | 'manual';

export function VerifyPage() {
  const dealer = useDealer();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('scan');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify(raw: string) {
    setError(null);
    if (!isValidDealCode(raw)) {
      setError('Enter the code exactly as shown on the buyer\'s screen, for example BB-7K2Q-41.');
      return;
    }
    setBusy(true);
    try {
      const offer = await api.verifyCode(raw);
      navigate(paths.offer(offer.offerId));
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not check the code. Try again.');
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void verify(code);
  }

  return (
    <>
      <h1>Verify a buyer</h1>
      <p className="d-muted">
        The buyer shows a one-time deal code in their BulkBuy app. Scan the QR code or type the code to see their approved offer.
        Buyer contact details stay private.
      </p>

      {!dealer.verified && (
        <p className="d-notice" role="status">Your business is waiting for admin verification. Code checking opens once you are approved.</p>
      )}

      <div className="d-chips" role="group" aria-label="How to enter the code">
        <button type="button" className={mode === 'scan' ? 'd-chipbtn is-active' : 'd-chipbtn'} aria-pressed={mode === 'scan'} onClick={() => setMode('scan')}>
          Scan QR code
        </button>
        <button type="button" className={mode === 'manual' ? 'd-chipbtn is-active' : 'd-chipbtn'} aria-pressed={mode === 'manual'} onClick={() => setMode('manual')}>
          Enter code
        </button>
      </div>

      <section className="d-card d-verify" aria-label={mode === 'scan' ? 'QR scanner' : 'Manual code entry'}>
        {mode === 'scan' ? (
          <QrScanner onCode={(found) => void verify(found)} />
        ) : (
          <form className="d-form" onSubmit={onSubmit} noValidate>
            <Field
              id="deal-code"
              label="Deal code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="BB-7K2Q-41"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              hint="Shown under the QR code in the buyer's app"
            />
            <button type="submit" className="d-btn" disabled={busy}>{busy ? 'Checking...' : 'Check code'}</button>
          </form>
        )}
        {error && <p className="d-alert" role="alert">{error}</p>}
        {busy && mode === 'scan' && <p className="d-loading" role="status">Checking the code...</p>}
      </section>
    </>
  );
}
