import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      setLoading(true);
      await login(email, password);
      navigate("/buyer/dashboard", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to log in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell">
        <div className="auth-visual">
          <div className="auth-brand">
            <span className="brand-symbol">Q</span>
            <span>QUORUM</span>
          </div>

          <div className="auth-visual-content">
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              THE POWER OF COLLECTIVE BUYING
            </span>

            <h1>
              Better deals.
              <br />
              <span>Stronger together.</span>
            </h1>

            <p>
              Bring buyers together, unlock better prices and make every
              purchase count.
            </p>

            <div className="auth-feature-list">
              <div className="auth-feature">
                <span className="auth-feature-icon">
                  <Users size={19} />
                </span>
                <div>
                  <strong>Collective purchasing</strong>
                  <small>Join buyers and unlock group advantages.</small>
                </div>
              </div>

              <div className="auth-feature">
                <span className="auth-feature-icon">
                  <ShieldCheck size={19} />
                </span>
                <div>
                  <strong>Transparent deals</strong>
                  <small>Explore offers with confidence.</small>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-visual-footer">
            <span>BUY SMARTER. BUY TOGETHER.</span>
            <span>© 2026 QUORUM</span>
          </div>
        </div>

        <div className="auth-form-panel">
          <div className="auth-mobile-brand">
            <span className="brand-symbol">Q</span>
            <span>QUORUM</span>
          </div>

          <div className="auth-form-container">
            <div className="auth-heading">
              <span className="auth-overline">BUYER PORTAL</span>
              <h2>Welcome back</h2>
              <p>Sign in to continue your collective buying journey.</p>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              <label htmlFor="buyer-email">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={18} />
                <input
                  id="buyer-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="auth-password-heading">
                <label htmlFor="buyer-password">Password</label>
              </div>

              <div className="auth-input-wrap">
                <LockKeyhole size={18} />
                <input
                  id="buyer-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button className="auth-submit" type="submit" disabled={loading}>
                {loading ? "Signing in..." : "Sign in"}
                {!loading && <ArrowRight size={18} />}
              </button>
            </form>

            <p className="auth-switch">
              New to QUORUM? <Link to="/buyer/register">Create an account</Link>
            </p>

            <div className="auth-security-note">
              <ShieldCheck size={16} />
              <span>Your account and information are protected.</span>
            </div>
          </div>

          <div className="auth-panel-footer">
            <Link to="/buyer/register">Create buyer account</Link>
            <span>QUORUM Buyer Experience</span>
          </div>
        </div>
      </section>
    </main>
  );
}
