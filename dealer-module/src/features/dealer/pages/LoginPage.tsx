import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Field } from '../components/Field';
import { DEMO_PASSWORD } from '../api/seed';
import { paths } from '../routes';
import { AuthShell } from './AuthShell';

const DEMO_ACCOUNTS = [
  { label: 'Dealer A', email: 'dealer-a@demo.in' },
  { label: 'Dealer B', email: 'dealer-b@demo.in' },
  { label: 'Dealer C', email: 'dealer-c@demo.in' },
];

export function LoginPage() {
  const { dealer, ready, signIn } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? paths.dashboard;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (ready && dealer) return <Navigate to={from} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Try again.');
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Sign in to your dealer account" intro="Use the email you registered with.">
      <form className="d-form" onSubmit={onSubmit} noValidate>
        {error && <p className="d-alert" role="alert">{error}</p>}
        <Field id="login-email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="login-password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="d-btn d-btn--block" type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
      <p className="d-switch">New to BulkBuy? <Link to={paths.register}>Register your business</Link></p>
      <section className="d-demo" aria-label="Demo accounts">
        <h2>Try a demo account</h2>
        <p className="d-hint">Sample data for testing. Password for all: {DEMO_PASSWORD}</p>
        <div className="d-demo__row">
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.email} type="button" className="d-btn d-btn--ghost" onClick={() => { setEmail(a.email); setPassword(DEMO_PASSWORD); setError(null); }}>
              Fill in {a.label}
            </button>
          ))}
        </div>
      </section>
    </AuthShell>
  );
}
