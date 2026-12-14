const API_BASE = "http://127.0.0.1:5000/api";
const STORAGE_KEYS = {
  AUTH: "quorum_current_user",
  TOKEN: "quorum_access_token",
  USER_OVERRIDES: "quorum_user_status_overrides",
  EXTRA_POOLS: "quorum_admin_extra_pools",
  BIDS: "quorum_admin_bids"
};

// Fallback sample bids until Member 2 adds GET /api/admin/bids
const defaultBids = [
  { id: 1, pool_id: 1, dealer_id: 2, dealer_name: "Metro Electronics", offered_price: 420, min_qty: 10, delivery_days: "3 Days", notes: "1-year brand warranty included", status: "pending" },
  { id: 2, pool_id: 1, dealer_id: 3, dealer_name: "Apex Tech Distributors", offered_price: 400, min_qty: 15, delivery_days: "5 Days", notes: "Free bulk shipping", status: "pending" }
];

function getJSON(key, fallback) {
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) : fallback;
}

function setJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function authHeaders(includeJson = false) {
  const headers = {};
  if (includeJson) headers["Content-Type"] = "application/json";
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

// 1. Live FastAPI Login & Role Authentication (POST /api/auth/login)
async function loginUser(email, password) {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (!res.ok) {
      return { success: false, message: data.detail || "Invalid email or password." };
    }

    const user = data.user || data;
    setJSON(STORAGE_KEYS.AUTH, user);
    if (data.access_token) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, data.access_token);
    }
    return { success: true, user };
  } catch (err) {
    return { success: false, message: "Cannot reach FastAPI server at http://127.0.0.1:5000. Make sure uvicorn is running." };
  }
}

// 2. Role-Based Access Guard
function checkRoleAccess(requiredRole) {
  const user = getJSON(STORAGE_KEYS.AUTH, null);
  if (!user) {
    window.location.href = "admin-login.html";
    return null;
  }
  if (user.role !== requiredRole) {
    alert(`Access Denied: Your role (${user.role.toUpperCase()}) cannot access the ${requiredRole.toUpperCase()} module.`);
    window.location.href = "admin-login.html";
    return null;
  }
  return user;
}

function logoutUser() {
  localStorage.removeItem(STORAGE_KEYS.AUTH);
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  window.location.href = "admin-login.html";
}

// 3. Fetch Buyers & Dealers from FastAPI (GET /api/admin/users with JWT Bearer token)
async function fetchUsers() {
  const overrides = getJSON(STORAGE_KEYS.USER_OVERRIDES, {});
  try {
    const res = await fetch(`${API_BASE}/admin/users`, {
      headers: authHeaders()
    });
    if (res.ok) {
      const users = await res.json();
      return users.map(u => {
        const id = u.id ?? u.user_id;
        const defaultStatus = u.status || (u.role === "dealer" ? "pending" : "verified");
        return {
          id,
          name: u.name,
          email: u.email,
          role: u.role,
          business_name: u.business_name || "-",
          gst_number: u.gst_number || "-",
          status: overrides[id] || defaultStatus
        };
      });
    }
  } catch (err) {
    console.warn("GET /api/admin/users failed:", err);
  }
  return [];
}

// 4. Verify or Reject Dealer (calls backend if available, persists locally)
async function updateDealerStatusAPI(dealerId, newStatus) {
  try {
    await fetch(`${API_BASE}/admin/dealers/${dealerId}/verify`, {
      method: "PATCH",
      headers: authHeaders(true),
      body: JSON.stringify({ status: newStatus })
    });
  } catch (_) {}

  const overrides = getJSON(STORAGE_KEYS.USER_OVERRIDES, {});
  overrides[dealerId] = newStatus;
  setJSON(STORAGE_KEYS.USER_OVERRIDES, overrides);
}

// 5. Fetch Active Pools from FastAPI (GET /api/buyer/pools)
async function fetchPools() {
  const extraPools = getJSON(STORAGE_KEYS.EXTRA_POOLS, []);
  let apiPools = [];

  try {
    const res = await fetch(`${API_BASE}/buyer/pools`, {
      headers: authHeaders()
    });
    if (res.ok) {
      const rawPools = await res.json();
      apiPools = rawPools.map(p => {
        const id = p.pool_id ?? p.id;
        const localOverride = extraPools.find(ep => ep.id === id);
        return {
          id,
          product_name: p.product_name || `Product #${p.product_id}`,
          category: p.category || "General",
          target_qty: p.target_buyers ?? p.target_qty ?? 10,
          joined_qty: p.current_buyers ?? p.joined_qty ?? 1,
          base_price: p.base_price ?? 0,
          deadline: p.deadline ? String(p.deadline).split("T")[0] : "2027-01-01",
          status: localOverride ? localOverride.status : (p.status || "open")
        };
      });
    }
  } catch (err) {
    console.warn("GET /api/buyer/pools failed:", err);
  }

  // Include admin-created pools that aren't in GET /api/buyer/pools yet
  const apiIds = new Set(apiPools.map(p => p.id));
  const customOnly = extraPools.filter(ep => !apiIds.has(ep.id));
  return [...apiPools, ...customOnly];
}

// 6. Create Pool (posts to FastAPI /api/buyer/pools if supported, and saves for Admin view)
async function createPoolAPI(poolData) {
  const currentUser = getJSON(STORAGE_KEYS.AUTH, { id: 1 });
  let createdId = Date.now() % 10000;

  try {
    const res = await fetch(`${API_BASE}/buyer/pools`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        product_id: 1,
        created_by: currentUser.id || 1,
        target_qty: poolData.target_qty,
        deadline: `${poolData.deadline}T00:00:00`
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.pool_id || data.id) createdId = data.pool_id || data.id;
    }
  } catch (_) {}

  const extraPools = getJSON(STORAGE_KEYS.EXTRA_POOLS, []);
  const newPool = {
    id: createdId,
    product_name: poolData.product_name,
    category: poolData.category,
    target_qty: poolData.target_qty,
    joined_qty: 1,
    base_price: poolData.base_price,
    deadline: poolData.deadline,
    status: "open"
  };
  extraPools.push(newPool);
  setJSON(STORAGE_KEYS.EXTRA_POOLS, extraPools);
  return newPool;
}

// 7. Fetch Dealer Bids
async function fetchBids() {
  try {
    const res = await fetch(`${API_BASE}/admin/bids`, {
      headers: authHeaders()
    });
    if (res.ok) return await res.json();
  } catch (_) {}

  const saved = getJSON(STORAGE_KEYS.BIDS, null);
  if (saved) return saved;
  setJSON(STORAGE_KEYS.BIDS, defaultBids);
  return defaultBids;
}

// 8. Approve Winning Offer & Publish Pool
async function approveBidAPI(bidId, poolId, adminNote) {
  try {
    await fetch(`${API_BASE}/admin/bids/${bidId}/approve`, {
      method: "PATCH",
      headers: authHeaders(true),
      body: JSON.stringify({ note: adminNote })
    });
  } catch (_) {}

  const bids = getJSON(STORAGE_KEYS.BIDS, defaultBids).map(b => {
    if (b.id === bidId) return { ...b, status: "approved", admin_note: adminNote };
    if (b.pool_id === poolId && b.status === "pending") return { ...b, status: "rejected" };
    return b;
  });
  setJSON(STORAGE_KEYS.BIDS, bids);

  const extraPools = getJSON(STORAGE_KEYS.EXTRA_POOLS, []);
  const idx = extraPools.findIndex(p => p.id === poolId);
  if (idx >= 0) {
    extraPools[idx].status = "published";
  } else {
    extraPools.push({ id: poolId, status: "published" });
  }
  setJSON(STORAGE_KEYS.EXTRA_POOLS, extraPools);
}
