import { useState } from "react";
import { Bell, Sun, Moon, ChevronDown, UserRound, ShoppingBag, CircleHelp, LogOut } from "lucide-react";
import {
  Navigate, NavLink, Route, Routes, useNavigate
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import "./App.css";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <>{children}</> : <Navigate to="/buyer/login" replace />;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/buyer/dashboard" replace /> : <>{children}</>;
}

function BuyerLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [, setPage] = useState("Dashboard");

  const name = user?.name || user?.email?.split("@")[0] || "Buyer";
  const initials = name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();

  function signOut() {
    logout();
    navigate("/buyer/login");
  }

  function go(path: string, label: string) {
    setPage(label);
    setProfileOpen(false);
    setNotificationsOpen(false);
    navigate(path);
  }

  return (
    <div className={`buyer-app ${dark ? "dark-theme" : ""}`}>
      <header className="buyer-navbar">
        <div className="nav-left">
          <button className="brand" onClick={() => go("/buyer/dashboard", "Dashboard")}>
            <span className="brand-mark">◇</span>
            <span>QUORUM</span>
          </button>

          <nav className="main-navigation">
            <NavLink to="/buyer/dashboard" onClick={() => setPage("Dashboard")}>Dashboard</NavLink>
            <NavLink to="/buyer/pools" onClick={() => setPage("Available Pools")}>Available Pools</NavLink>
            <NavLink to="/buyer/joined-pools" onClick={() => setPage("Joined Pools")}>Joined Pools</NavLink>
          </nav>
        </div>

        <div className="nav-actions">
          <div className="nav-popover-wrap">
            <button className="icon-button notification-button" title="Notifications"
              onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false); }}>
              <Bell size={19} strokeWidth={2} />
              <span className="notification-dot" />
            </button>
            {notificationsOpen && (
              <div className="nav-dropdown notification-dropdown">
                <h3>Notifications</h3>
                <div className="notification-item">
                  <span className="notification-symbol">●</span>
                  <div><strong>Welcome to QUORUM</strong><small>Your buyer account is ready.</small></div>
                </div>
                <div className="notification-item">
                  <span className="notification-symbol">●</span>
                  <div><strong>Explore available pools</strong><small>Discover current bulk-buy opportunities.</small></div>
                </div>
                <p className="dropdown-foot">You're all caught up.</p>
              </div>
            )}
          </div>

          <button className="icon-button" title="Toggle theme" onClick={() => setDark(!dark)}>
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          <div className="nav-popover-wrap">
            <button className="profile-trigger" onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false); }}>
              <span className="avatar">{initials}</span>
              <span className="profile-trigger-name">{name}</span>
              <span className="chevron"><ChevronDown size={16} /></span>
            </button>
            {profileOpen && (
              <div className="nav-dropdown profile-dropdown">
                <div className="dropdown-user">
                  <span className="avatar large">{initials}</span>
                  <div><strong>{name}</strong><small>{user?.email}</small></div>
                </div>
                <div className="dropdown-divider" />
                <button onClick={() => go("/buyer/profile", "My Profile")}><UserRound size={17} /> <span>My Profile</span></button>
                <button onClick={() => go("/buyer/orders", "My Orders")}><ShoppingBag size={17} /> <span>My Orders</span></button>
                <button onClick={() => go("/buyer/support", "Help & Support")}><CircleHelp size={17} /> <span>Help & Support</span></button>
                <div className="dropdown-divider" />
                <button className="logout-option" onClick={signOut}><LogOut size={17} /> <span>Logout</span></button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="buyer-content">
        <Routes>
          <Route path="/dashboard" element={<Dashboard name={name} />} />
          <Route path="/pools" element={<AvailablePools />} />
          <Route path="/joined-pools" element={<JoinedPools />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/support" element={<SupportPage />} />
          <Route path="*" element={<Navigate to="/buyer/dashboard" replace />} />
        </Routes>
      </main>

      <footer className="buyer-footer">
        <span>© 2026 QUORUM. All rights reserved.</span>
        <span>Smarter bulk buying, together.</span>
      </footer>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: {
  eyebrow: string; title: string; description: string; action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div><span className="page-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {action}
    </div>
  );
}

function Dashboard({ name }: { name: string }) {
  const navigate = useNavigate();

  return (
    <>
      <PageHeading
        eyebrow="BUYER OVERVIEW"
        title={`Welcome back, ${name}!`}
        description="Discover opportunities, join buying pools and manage your purchases."
        action={
          <button className="primary-button" onClick={() => navigate("/buyer/pools")}>
            Explore Pools →
          </button>
        }
      />

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <h2>Recently Added Pools</h2>
            <p>New bulk-buy opportunities will appear here.</p>
          </div>
          <button className="text-button" onClick={() => navigate("/buyer/pools")}>
            View all pools →
          </button>
        </div>
        <div className="empty-state">
          <h3>No pools available</h3>
          <p>Pool information will appear here once connected to the database.</p>
        </div>
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <h2>Your Recent Activity</h2>
            <p>Your pool participation activity will appear here.</p>
          </div>
          <button className="text-button" onClick={() => navigate("/buyer/joined-pools")}>
            View joined pools →
          </button>
        </div>
        <div className="empty-state">
          <h3>No recent activity</h3>
          <p>Your activity will appear here when you participate in pools.</p>
        </div>
      </section>
    </>
  );
}
function AvailablePools() {
  return (
    <>
      <PageHeading
        eyebrow="DISCOVER OPPORTUNITIES"
        title="Available Pools"
        description="Available bulk-buying opportunities will appear here."
      />
      <div className="empty-state">
        <h3>No pools available</h3>
        <p>There are currently no pool records to display. Connect the database to load available pools.</p>
      </div>
    </>
  );
}

function JoinedPools() {
  return (
    <>
      <PageHeading
        eyebrow="YOUR PARTICIPATION"
        title="My Joined Pools"
        description="Track your commitments and follow the progress of your pools."
      />
      <div className="empty-state">
        <h3>You haven't joined any pools</h3>
        <p>Your joined pools will appear here once pool data is connected.</p>
      </div>
    </>
  );
}
function ProfilePage() {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const email = user?.email || "";
  const initials = (name || email || "B")
    .split(" ")
    .filter(Boolean)
    .map(part => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return <>
    <PageHeading
      eyebrow="ACCOUNT SETTINGS"
      title="My Profile"
      description="Manage your personal information and account details."
    />

    <section className="profile-card profile-card-modern">
      <div className="profile-cover" />

      <div className="profile-main profile-main-modern">
        <div className="profile-avatar profile-avatar-modern">
          {initials}
        </div>

        <div className="profile-heading">
          <h2>{name || "Buyer"}</h2>
          <p>{email}</p>
          <span className="profile-account-label">Buyer Account</span>
        </div>

        <button
          type="button"
          className="profile-edit-button"
          onClick={() => setEditing(!editing)}
        >
          {editing ? "Cancel Editing" : "Edit Profile"}
        </button>
      </div>

      <div className="profile-section-heading">
        <div>
          <h3>Personal Information</h3>
          <p>Your account information and contact details.</p>
        </div>
      </div>

      <div className="profile-fields profile-fields-modern">
        <label>
          <span>Full Name</span>
          <input
            disabled={!editing}
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Enter your full name"
          />
        </label>

        <label>
          <span>Email Address</span>
          <input
            disabled
            type="email"
            value={email}
            placeholder="Email address"
          />
        </label>

        <label>
          <span>Phone Number</span>
          <input
            disabled={!editing}
            type="tel"
            value={phone}
            onChange={event => setPhone(event.target.value)}
            placeholder="Enter your phone number"
          />
        </label>

        <label>
          <span>Delivery Address</span>
          <textarea
            disabled={!editing}
            value={address}
            onChange={event => setAddress(event.target.value)}
            placeholder="Enter your delivery address"
            rows={3}
          />
        </label>
      </div>

      {editing && (
        <div className="profile-edit-note">
          Profile editing is currently a frontend preview. Changes will not
          be permanently saved until the profile update API is connected.
        </div>
      )}
    </section>

    <OrdersTable />
  </>;
}

function OrdersPage() {
  return <>
    <PageHeading
      eyebrow="PURCHASE HISTORY"
      title="My Orders"
      description="View your purchase history and order details."
    />
    <OrdersTable />
  </>;
}

function OrdersTable() {
  return (
    <section className="dashboard-section orders-section-modern">
      <div className="section-heading">
        <div>
          <h2>Previous Orders</h2>
          <p>Your purchase history will appear here.</p>
        </div>
      </div>

      <div className="orders-empty-modern">
        <div className="orders-empty-icon">▤</div>
        <h3>No orders yet</h3>
        <p>
          You have no order records available. Your orders will appear here
          once purchase history is connected to the database.
        </p>
      </div>
    </section>
  );
}
function SupportPage() {
  const [open, setOpen] = useState<number | null>(0);
  const faqs = [
    ["How do I join a pool?", "Open Available Pools, select a pool and review its details and participation conditions. Joining will be enabled once the backend pool endpoint is connected."],
    ["How can I track my joined pools?", "Visit Joined Pools to see participation and pool progress."],
    ["What happens if a pool does not reach its target?", "The final outcome and any payment or refund process depend on the pool's terms and the platform's backend workflow."],
    ["Where can I view previous orders?", "Open your profile or My Orders from the profile menu."]
  ];
  return <>
    <PageHeading eyebrow="WE ARE HERE TO HELP" title="Help & Support" description="Find answers to common questions about your QUORUM buyer account." />
    <div className="support-card"><h2>Frequently Asked Questions</h2>{faqs.map(([q, a], i) =>
      <div className="faq-item" key={q}><button onClick={() => setOpen(open === i ? null : i)}><strong>{q}</strong><span>{open === i ? "−" : "+"}</span></button>{open === i && <p>{a}</p>}</div>
    )}</div>
    <div className="support-contact"><div><h3>Still need help?</h3><p>Contact your QUORUM support team for assistance.</p></div><a href="mailto:support@quorum.example">Contact Support →</a></div>
  </>;
}

function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/buyer/login" replace />} />
    <Route path="/buyer/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
    <Route path="/buyer/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
    <Route path="/buyer/*" element={<ProtectedRoute><BuyerLayout /></ProtectedRoute>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}





