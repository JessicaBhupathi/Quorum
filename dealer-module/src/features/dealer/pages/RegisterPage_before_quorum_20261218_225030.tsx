import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api';
import { Field } from '../components/Field';
import { useAsync } from '../lib/useAsync';
import { validateRegister, type RegisterErrors, type RegisterValues } from '../lib/validation';
import { paths } from '../routes';
import { CITIES } from '../types';
import { AuthShell } from './AuthShell';

const EMPTY: RegisterValues = {
  businessName: '', ownerName: '', phone: '', email: '', city: '', gstin: '', password: '', confirmPassword: '',
};

export function RegisterPage() {
  const { dealer, ready, register } = useAuth();
  const [values, setValues] = useState<RegisterValues>(EMPTY);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const settings = useAsync(() => api.getRegistrationSettings(), []);

  if (ready && dealer) return <Navigate to={paths.dashboard} replace />;

  const set = (key: keyof RegisterValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateRegister(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    if (documentFile) {
      const extension = documentFile.name.toLowerCase().split('.').pop();
      if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension || '')) {
        setFormError('Upload a PDF, JPG or PNG document.');
        return;
      }
      if (documentFile.size === 0 || documentFile.size > 5 * 1024 * 1024) {
        setFormError('The document must be non-empty and 5 MB or smaller.');
        return;
      }
    }

    setBusy(true);
    try {
      const { confirmPassword: _confirm, ...input } = values;
      void _confirm;
      await register(input, documentFile ?? undefined);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not register. Try again.');
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Register your business" intro="An admin verifies every dealer before they can place bids.">
      {settings.loading && <p className="d-loading" role="status">Checking whether registration is open...</p>}
      {settings.error && (
        <p className="d-alert" role="alert">
          {settings.error} <button className="d-link" type="button" onClick={settings.reload}>Try again</button>
        </p>
      )}
      {settings.data && !settings.data.registrationEnabled && (
        <p className="d-notice" role="status">
          Dealer registration is closed right now. A BulkBuy admin can open it or create your account. Already registered?{' '}
          <Link to={paths.login}>Sign in</Link>
        </p>
      )}
      {settings.data?.registrationEnabled && (
      <form className="d-form" onSubmit={onSubmit} noValidate>
        {formError && <p className="d-alert" role="alert">{formError}</p>}
        <Field id="reg-business" label="Business or showroom name" value={values.businessName} onChange={set('businessName')} error={errors.businessName} autoComplete="organization" />
        <Field id="reg-owner" label="Owner or manager name" value={values.ownerName} onChange={set('ownerName')} error={errors.ownerName} autoComplete="name" />
        <div className="d-grid2">
          <Field id="reg-phone" label="Mobile number" type="tel" inputMode="numeric" value={values.phone} onChange={set('phone')} error={errors.phone} hint="10 digits, with or without +91" autoComplete="tel" />
          <Field id="reg-email" label="Email" type="email" value={values.email} onChange={set('email')} error={errors.email} autoComplete="email" />
        </div>
        <div className="d-field">
          <label htmlFor="reg-city">City you sell in</label>
          <select id="reg-city" value={values.city} onChange={set('city')} aria-invalid={errors.city ? true : undefined} aria-describedby={errors.city ? 'reg-city-error' : undefined}>
            <option value="">Choose a city</option>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {errors.city && <p className="d-error" id="reg-city-error">{errors.city}</p>}
        </div>
        <Field id="reg-gstin" label="GSTIN" value={values.gstin} onChange={set('gstin')} error={errors.gstin} hint="15 characters, used to verify your business" autoCapitalize="characters" />
        <div className="d-field d-optional-upload">
          <label htmlFor="reg-document">Business proof / GST certificate <span className="d-optional-tag">Optional</span></label>
          <div className="d-upload-row">
            <span className="d-upload-check" aria-hidden="true">?</span>
            <span className="d-upload-name">{documentFile ? documentFile.name : 'Choose a verification document'}</span>
            <label className="d-upload-pick" htmlFor="reg-document" title="Choose a document" aria-label="Choose a document">?</label>
          </div>
          <input
            id="reg-document"
            className="d-file-hidden"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)}
          />
          <p className="d-hint">PDF, JPG or PNG ? Maximum 5 MB</p>
          <button className="d-skip-upload" type="button" onClick={() => setDocumentFile(null)}>
            Skip for now
          </button>
        </div>
        <div className="d-grid2">
          <Field id="reg-password" label="Password" type="password" value={values.password} onChange={set('password')} error={errors.password} autoComplete="new-password" />
          <Field id="reg-confirm" label="Confirm password" type="password" value={values.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} autoComplete="new-password" />
        </div>
        <button className="d-btn d-btn--block" type="submit" disabled={busy}>{busy ? 'Creating account...' : 'Create dealer account'}</button>
      </form>
      )}
      <p className="d-switch">Already registered? <Link to={paths.login}>Sign in</Link></p>
    </AuthShell>
  );
}
