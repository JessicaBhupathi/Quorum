const API_BASE_URL = "http://localhost:5000/api";

// Default seed data (used automatically if backend server is offline)
const defaultUsers = [
  { id: 1, name: "Aarav Sharma", email: "aarav@buyer.com", role: "buyer", business_name: "-", gst_number: "-", status: "verified" },
  { id: 2, name: "Priya Nair", email: "priya@buyer.com", role: "buyer", business_name: "-", gst_number: "-", status: "verified" },
  { id: 3, name: "Ramesh Kumar", email: "ramesh@metro.com", role: "dealer", business_name: "Metro Electronics", gst_number: "37AABCU9603R1ZM", status: "pending" },
  { id: 4, name: "Sneha Traders", email: "sneha@wholesale.com", role: "dealer", business_name: "Sneha Wholesale", gst_number: "29AAACW3775F002", status: "verified" }
];

const defaultPools = [
  { id: 101, product_name: "Ergonomic Office Chairs", category: "Furniture", target_qty: 50, joined_qty: 42, base_price: 4500, deadline: "2026-12-20", status: "open" },
  { id: 102, product_name: "27-inch IPS Monitors", category: "Electronics", target_qty: 30, joined_qty: 30, base_price: 14000, deadline: "2026-12-15", status: "open" }
];

const defaultBids = [
  { id: 201, pool_id: 101, dealer_name: "Metro Electronics", offered_price: 3650, min_qty: 40, delivery_days: "5 Days", notes: "Free doorstep delivery + 2 yr warranty", status: "pending" },
  { id: 202, pool_id: 101, dealer_name: "Sneha Wholesale", offered_price: 3800, min_qty: 35, delivery_days: "3 Days", notes: "Includes installation", status: "pending" },
  { id: 203, pool_id: 102, dealer_name: "TechHub Distributors", offered_price: 11800, min_qty: 25, delivery_days: "4 Days", notes: "HDMI cable included", status: "pending" }
];

// Initialize local fallback storage if empty
if (!localStorage.getItem("quorum_users")) localStorage.setItem("quorum_users", JSON.stringify(defaultUsers));
if (!localStorage.getItem("quorum_pools")) localStorage.setItem("quorum_pools", JSON.stringify(defaultPools));
if (!localStorage.getItem("quorum_bids")) localStorage.setItem("quorum_bids", JSON.stringify(defaultBids));

// --- 1. AUTHENTICATION & ROLE-BASED ACCESS CONTROL (RBAC) ---
async function loginUser(email, password) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) throw new Error("Invalid credentials");
    const data = await res.json();
    localStorage.setItem("quorum_token", data.token || "live-jwt-token");
    localStorage.setItem("quorum_current_user", JSON.stringify(data.user));
    return { success: true, user: data.user };
  } catch (err) {
    // Fallback demo authentication supporting Admin, Buyer, and Dealer roles
    const demoAccounts = {
      "admin@quorum.com": { id: 99, name: "Quorum Admin", email: "admin@quorum.com", role: "admin", pass: "admin123" },
      "buyer@quorum.com": { id: 1, name: "Aarav Sharma", email: "buyer@quorum.com", role: "buyer", pass: "buyer123" },
      "dealer@quorum.com": { id: 4, name: "Sneha Traders", email: "dealer@quorum.com", role: "dealer", pass: "dealer123" }
    };
    const account = demoAccounts[email.toLowerCase()];
    if (account && account.pass === password) {
      const userObj = { id: account.id, name: account.name, email: account.email, role: account.role };
      localStorage.setItem("quorum_token", "demo-token-" + account.role);
      localStorage.setItem("quorum_current_user", JSON.stringify(userObj));
      return { success: true, user: userObj };
    }
    return { success: false, message: "Invalid email or password." };
  }
}

function checkRoleAccess(requiredRole) {
  const userRaw = localStorage.getItem("quorum_current_user");
  if (!userRaw) {
    alert("Access Denied: Please log in first.");
    window.location.href = "admin-login.html";
    return null;
  }
  const user = JSON.parse(userRaw);
  if (user.role !== requiredRole) {
    alert(`Access Denied: '${user.role.toUpperCase()}' accounts cannot access the ${requiredRole.toUpperCase()} module.`);
    window.location.href = "admin-login.html";
    return null;
  }
  return user;
}

function logoutUser() {
  localStorage.removeItem("quorum_token");
  localStorage.removeItem("quorum_current_user");
  window.location.href = "admin-login.html";
}

// --- 2. API HELPERS WITH AUTOMATIC LOCAL FALLBACK ---
async function fetchUsers() {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/users`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return JSON.parse(localStorage.getItem("quorum_users"));
  }
}

async function updateDealerStatusAPI(dealerId, status) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/dealers/${dealerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    if (!res.ok) throw new Error();
  } catch {
    const users = JSON.parse(localStorage.getItem("quorum_users"));
    const target = users.find(u => u.id === dealerId);
    if (target) target.status = status;
    localStorage.setItem("quorum_users", JSON.stringify(users));
  }
}

async function fetchPools() {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/pools`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return JSON.parse(localStorage.getItem("quorum_pools"));
  }
}

async function createPoolAPI(newPool) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/pools`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPool)
    });
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    const pools = JSON.parse(localStorage.getItem("quorum_pools"));
    const created = { id: Date.now() % 10000, joined_qty: 0, status: "open", ...newPool };
    pools.push(created);
    localStorage.setItem("quorum_pools", JSON.stringify(pools));
    return created;
  }
}

async function fetchBids() {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/bids`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return JSON.parse(localStorage.getItem("quorum_bids"));
  }
}

async function approveBidAPI(bidId, poolId, note) {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/bids/${bidId}/approve`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note })
    });
    if (!res.ok) throw new Error();
  } catch {
    const bids = JSON.parse(localStorage.getItem("quorum_bids"));
    bids.forEach(b => {
      if (b.pool_id === poolId) b.status = (b.id === bidId) ? "approved" : "rejected";
    });
    localStorage.setItem("quorum_bids", JSON.stringify(bids));

    const pools = JSON.parse(localStorage.getItem("quorum_pools"));
    const pool = pools.find(p => p.id === poolId);
    if (pool) pool.status = "published";
    localStorage.setItem("quorum_pools", JSON.stringify(pools));
  }
}
