
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api';
import { paths } from '../routes';
import { NotificationCenter } from './NotificationCenter';

type UploadState = 'idle' | 'uploading' | 'success' | 'error';
type DealerTheme = 'light' | 'dark';

const THEME_KEY = 'quorum-dealer-theme';

function getSavedTheme(): DealerTheme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function Layout() {
  const { dealer, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [selectedFile, setSelectedFile] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [theme, setTheme] = useState<DealerTheme>(getSavedTheme);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const location = useLocation();

  const isVerifyRoute = location.pathname === paths.verify;
  const showHeaderBack = isVerifyRoute || verificationOpen;
  const hideNavigation = isVerifyRoute || verificationOpen;

  const link = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'd-nav__link is-active' : 'd-nav__link';

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Theme still works for this session if storage is unavailable.
    }
  }, [theme]);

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
      setUploadError(
        error instanceof Error ? error.message : 'Upload failed. Please try again.'
      );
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
      <a className="d-skip" href="#dealer-main">
        Skip to content
      </a>

      <div className="d-frame" data-theme={theme}>
        <header className="d-header">
          <div className="d-header__inner">
            <div className="d-header__identity">
              <span className="d-brand">
                Quorum <small>Dealer portal</small>
              </span>

              {showHeaderBack && (
                <button
                  type="button"
                  className="d-header__back"
                  onClick={() => {
                    if (verificationOpen) {
                      setVerificationOpen(false);
                    } else {
                      navigate(paths.dashboard);
                    }
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m12 19-7-7 7-7M5 12h14" />
                  </svg>
                  <span>Back</span>
                </button>
              )}
            </div>

            {!hideNavigation && (
              <nav className="d-nav" aria-label="Dealer navigation">
                <NavLink to={paths.dashboard} className={link}>
                  Dashboard
                </NavLink>

                {dealer?.verified ? (
                  <NavLink to="/dealer/create-bid" className={link}>
                    + Create New Bid
                  </NavLink>
                ) : (
                  <span
                    className="d-nav__link"
                    aria-disabled="true"
                    title="Complete dealer verification to create bids"
                  >
                    Create New Bid · Verification required
                  </span>
                )}

                <NavLink to={paths.bids} className={link}>
                  My Bids
                </NavLink>

                <NavLink to={paths.awards} className={link}>
                  Awards &amp; Orders
                </NavLink>

                <NavLink to={paths.settlements} className={link}>
                  Settlements
                </NavLink>

                <NavLink to={paths.verify} className={link}>
                  Verify Buyer
                </NavLink>
              </nav>
            )}

            <div className="d-header-actions">
              {!hideNavigation && <NotificationCenter />}

              <button
                type="button"
                className="d-theme-toggle"
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                aria-pressed={theme === 'dark'}
                title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                onClick={() =>
                  setTheme((current) =>
                    current === 'dark' ? 'light' : 'dark'
                  )
                }
              >
                {theme === 'dark' ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />
                  </svg>
                )}
              </button>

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

                  <span className="d-user__name">
                    {dealer?.businessName}
                  </span>

                  <span className="d-profile-chevron" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </span>
                </button>

                {menuOpen && (
                  <div className="d-profile-menu" role="menu">
                    {!dealer?.verified && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setVerificationOpen(true);
                        }}
                      >
                        <span>Verify your account</span>
                        <span className="d-menu-pending">Pending</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setVerificationOpen(false);
                        navigate(paths.dashboard);
                      }}
                    >
                      Dashboard
                    </button>

                    <div className="d-menu-divider" />

                    <button
                      type="button"
                      role="menuitem"
                      className="d-menu-signout"
                      onClick={handleSignOut}
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main id="dealer-main" className="d-main" tabIndex={-1}>
          {verificationOpen ? (
            <section
              className="d-account-verify"
              aria-labelledby="d-account-verify-title"
            >
              <div className="d-account-verify__card">
                <div className="d-verify-orbit" aria-hidden="true">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </div>

                <p className="d-verify-eyebrow">DEALER ACCOUNT</p>
                <h1 id="d-account-verify-title">Verify your account</h1>

                <p className="d-verify-intro">
                  Upload your GST certificate or business proof so our team
                  can review your dealer account.
                </p>

                {dealer?.verified ? (
                  <div className="d-verify-success">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m5 12 4 4L19 6" />
                    </svg>
                    <strong>Your account is verified.</strong>
                  </div>
                ) : uploadState === 'success' ? (
                  <div className="d-verify-success">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m5 12 4 4L19 6" />
                    </svg>
                    <strong>Document uploaded successfully.</strong>
                    <p>
                      Your verification is pending admin review. Bidding will
                      be available after approval.
                    </p>
                    <p className="d-verify-filename">{selectedFile}</p>
                  </div>
                ) : (
                  <>
                    <input
                      ref={fileRef}
                      className="d-file-hidden"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(event) =>
                        uploadSelectedFile(event.target.files?.[0])
                      }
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
                          <small>
                            Please wait while we securely upload your file
                          </small>
                        </>
                      ) : (
                        <>
                          <strong>
                            {uploadState === 'error' ? 'Try again' : 'Verify'}
                          </strong>
                          <small>Upload document to continue</small>
                        </>
                      )}
                    </button>

                    <p className="d-verify-formats">
                      PDF, PNG or JPG · Maximum 5 MB
                    </p>

                    {uploadError && (
                      <p className="d-alert" role="alert">
                        {uploadError}
                      </p>
                    )}

                    {selectedFile && (
                      <p className="d-verify-filename">
                        Selected: {selectedFile}
                      </p>
                    )}
                  </>
                )}

                <p className="d-verify-footnote">
                  Uploading a document submits it for review. Only an
                  administrator can approve your account.
                </p>
              </div>
            </section>
          ) : (
            <div key={location.pathname} className="d-page-transition">
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </>
  );
}