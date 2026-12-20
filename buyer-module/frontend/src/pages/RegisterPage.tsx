import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!name.trim() || !email.trim() || !password || !confirmPassword) {
      setError("Please complete all fields.");
      return;
    }

    if (name.trim().length < 2) {
      setError("Name must contain at least 2 characters.");
      return;
    }

    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const message = await register(name, email, password);
      setSuccess(message);

      setTimeout(() => {
        navigate("/buyer/login", { replace: true });
      }, 1200);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Registration failed. Please try again."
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
              YOUR BUYING COMMUNITY STARTS HERE
            </span>

            <h1>
              One community.
              <br />
              <span>More buying power.</span>
            </h1>

            <p>
              Create your buyer account and discover the advantage of
              purchasing together.
            </p>

            <div className="auth-feature-list">
              <div className="auth-feature">
                <span className="auth-feature-icon">
                  <UserRound size={19} />
                </span>
                <div>
                  <strong>Simple onboarding</strong>
                  <small>Get started with your buyer profile.</small>
                </div>
              </div>

              <div className="auth-feature">
                <span className="auth-feature-icon">
                  <ShieldCheck size={19} />
                </span>
                <div>
                  <strong>Built for buyers</strong>
                  <small>Discover pools and participate in group deals.</small>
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

          <div className="auth-form-container register-form-container">
            <div className="auth-heading">
              <span className="auth-overline">BUYER REGISTRATION</span>
              <h2>Create account</h2>
              <p>Join the community and start buying smarter.</p>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              <label htmlFor="buyer-name">Full name</label>
              <div className="auth-input-wrap">
                <UserRound size={18} />
                <input
                  id="buyer-name"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                />
              </div>

              <label htmlFor="register-email">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={18} />
                <input
                  id="register-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <label htmlFor="register-password">Password</label>
              <div className="auth-input-wrap">
                <LockKeyhole size={18} />
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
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

              <label htmlFor="confirm-password">Confirm password</label>
              <div className="auth-input-wrap">
                <LockKeyhole size={18} />
                <input
                  id="confirm-password"
                  type="password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>

              {error && <div className="auth-error">{error}</div>}
              {success && <div className="auth-success">{success}</div>}

              <button className="auth-submit" type="submit" disabled={loading}>
                {loading ? "Creating account..." : "Create buyer account"}
                {!loading && <ArrowRight size={18} />}
              </button>
            </form>

            <p className="auth-switch">
              Already have an account?{" "}
              <Link to="/buyer/login">Sign in</Link>
            </p>
          </div>

          <div className="auth-panel-footer">
            <Link to="/buyer/login">Back to sign in</Link>
            <span>QUORUM Buyer Experience</span>
          </div>
        </div>
      </section>
    </main>
  );
}
