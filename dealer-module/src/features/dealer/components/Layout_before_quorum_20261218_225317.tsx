import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api';
import { paths } from '../routes';

type UploadState = 'idle' | 'uploading' | 'success' | 'error';

export function Layout() {
  const { dealer, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [selectedFile, setSelectedFile] = useState('');
  const [uploadError, setUploadError] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const link = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'd-nav__link is-active' : 'd-nav__link';

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [menuOpen]);

  async function uploadSelectedFile(file?: File) {
    if (!file) return;
    const extension = file.name.toLowerCase().split('.').pop();
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension || '')) {
      setUploadError('Please choose a PDF, JPG or PNG document.');
      setUploadState('error');
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setUploadError('The file must be non-empty and 5 MB or smaller.');
      setUploadState('error');
      return;
    }

    setSelectedFile(file.name);
    setUploadError('');
    setUploadState('uploading');
    try {
      await api.uploadDocument(file);
      setUploadState('success');
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Upload failed. Please try again.');
      setUploadState('error');
    }
  }

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
    navigate(paths.login, { replace: true });
  }

  return (
    <>
      <a className="d-skip" href="#dealer-main">Skip to content</a>
      <div className="d-frame">
        <header className="d-header">
          <div className="d-header__inner">
            <span className="d-brand">BulkBuy <small>Dealer portal</small></span>
            <nav className="d-nav" aria-label="Dealer navigation">
              <NavLink to={paths.dashboard} className={link}>Dashboard</NavLink>
              <NavLink to={paths.pools} className={link}>Available pools</NavLink>
              <NavLink to={paths.bids} className={link}>My bids</NavLink>
              <NavLink to={paths.verify} className={link}>Verify buyer</NavLink>
            </nav>

            <div className="d-profile" ref={menuRef}>
              <button
                type="button"
                className="d-user"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((open) => !open)}
              >
                <span className="d-avatar" aria-hidden="true">
                  {(dealer?.businessName ?? '?').charAt(0).toUpperCase()}
                </span>
                <span className="d-user__name">{dealer?.businessName}</span>
                <span className="d-profile-chevron" aria-hidden="true">?</span>
              </button>

              {menuOpen && (
                <div className="d-profile-menu" role="menu">
                  {!dealer?.verified && (
                    <button type="button" role="menuitem" onClick={() => {
                      setMenuOpen(false);
                      setVerificationOpen(true);
                    }}>
                      <span>Verify your account</span>
                      <span className="d-menu-pending">Pending</span>
                    </button>
                  )}
                  <button type="button" role="menuitem" onClick={() => {
                    setMenuOpen(false);
                    setVerificationOpen(false);
                    navigate(paths.dashboard);
                  }}>Dashboard</button>
                  <div className="d-menu-divider" />
                  <button type="button" role="menuitem" className="d-menu-signout" onClick={handleSignOut}>
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="dealer-main" className="d-main" tabIndex={-1}>
          {verificationOpen ? (
            <section className="d-account-verify" aria-labelledby="d-account-verify-title">
              <button
                type="button"
                className="d-verify-back"
                onClick={() => setVerificationOpen(false)}
              >? Back</button>

              <div className="d-account-verify__card">
                <div className="d-verify-orbit" aria-hidden="true">
                  <span>?</span>
                </div>
                <p className="d-verify-eyebrow">DEALER ACCOUNT</p>
                <h1 id="d-account-verify-title">Verify your account</h1>
                <p className="d-verify-intro">
                  Upload your GST certificate or business proof so our team can review your dealer account.
                </p>

                {dealer?.verified ? (
                  <div className="d-verify-success">
                    <span>?</span>
                    <strong>Your account is verified.</strong>
                  </div>
                ) : uploadState === 'success' ? (
                  <div className="d-verify-success">
                    <span>?</span>
                    <strong>Document uploaded successfully.</strong>
                    <p>Your verification is pending admin review. Bidding will be available after approval.</p>
                    <p className="d-verify-filename">{selectedFile}</p>
                  </div>
                ) : (
                  <>
                    <input
                      ref={fileRef}
                      className="d-file-hidden"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(event) => uploadSelectedFile(event.target.files?.[0])}
                    />
                    <button
                      type="button"
                      className="d-verify-action"
                      disabled={uploadState === 'uploading'}
                      onClick={() => fileRef.current?.click()}
                    >
                      {uploadState === 'uploading' ? (
                        <>
                          <span className="d-spinner" aria-hidden="true" />
                          <strong>Uploading...</strong>
                          <small>Please wait while we securely upload your file</small>
                        </>
                      ) : (
                        <>
                          <strong>{uploadState === 'error' ? 'Try again' : 'Verify'}</strong>
                          <small>Upload document to continue</small>
                        </>
                      )}
                    </button>
                    <p className="d-verify-formats">PDF, PNG or JPG ? Maximum 5 MB</p>
                    {uploadError && <p className="d-alert" role="alert">{uploadError}</p>}
                    {selectedFile && (
                      <p className="d-verify-filename">Selected: {selectedFile}</p>
                    )}
                  </>
                )}
                <p className="d-verify-footnote">
                  Uploading a document submits it for review. Only an administrator can approve your account.
                </p>
              </div>
            </section>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </>
  );
}
