const API_BASE = "http://127.0.0.1:5000/api";
const STORAGE_KEYS = {
  AUTH: "quorum_current_user",
  TOKEN: "quorum_access_token",
  USER_OVERRIDES: "quorum_user_status_overrides",
  EXTRA_POOLS: "quorum_admin_extra_pools"
};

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

// Member 2 Discount Tier Helper (0% <5, 5% 5-9, 10% 10-19, 15% 20+)
function getTierInfo(basePrice, joinedQty) {
  let discountPct = 0;
  let tierLabel = "Tier 0 (<5 buyers)";
  if (joinedQty >= 20) {
    discountPct = 15;
    tierLabel = "Tier 3 (20+ buyers • 15%)";
  } else if (joinedQty >= 10) {
    discountPct = 10;
    tierLabel = "Tier 2 (10–19 buyers • 10%)";
  } else if (joinedQty >= 5) {
    discountPct = 5;
    tierLabel = "Tier 1 (5–9 buyers • 5%)";
  }
  const tierPrice = Math.round(basePrice * (1 - discountPct / 100));
  return { discountPct, tierLabel, tierPrice };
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

// 3. Fetch Buyers & Dealers from FastAPI (GET /api/admin/users)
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

// 4. Verify or Reject Dealer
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

// 5. Fetch All Pools from FastAPI (GET /api/admin/pools)
async function fetchPools() {
  const extraPools = getJSON(STORAGE_KEYS.EXTRA_POOLS, []);
  let apiPools = [];

  try {
    const res = await fetch(`${API_BASE}/admin/pools`, {
      headers: authHeaders()
    });
    if (res.ok) {
      const rawPools = await res.json();
      apiPools = rawPools.map(p => {
        const id = p.pool_id ?? p.id;
        const joined = p.current_buyers ?? p.joined_qty ?? 1;
        const base = p.base_price ?? 0;
        const tier = getTierInfo(base, joined);
        return {
          id,
          product_name: p.product_name || `Product #${p.product_id}`,
          category: p.category || "General",
          target_qty: p.target_buyers ?? p.target_qty ?? 10,
          joined_qty: joined,
          base_price: base,
          final_price: p.final_price ?? tier.tierPrice,
          discount_percentage: p.discount_percentage ?? tier.discountPct,
          tier_label: tier.tierLabel,
          deadline: p.deadline ? String(p.deadline).split("T")[0] : "2027-01-01",
          status: p.status || "open"
        };
      });
    }
  } catch (err) {
    console.warn("GET /api/admin/pools failed:", err);
  }

  const apiIds = new Set(apiPools.map(p => p.id));
  const customOnly = extraPools.filter(ep => !apiIds.has(ep.id));
  return [...apiPools, ...customOnly];
}

// 6. Create Pool
async function createPoolAPI(poolData) {
  const extraPools = getJSON(STORAGE_KEYS.EXTRA_POOLS, []);
  const tier = getTierInfo(poolData.base_price, 1);
  const newPool = {
    id: Date.now() % 10000,
    product_name: poolData.product_name,
    category: poolData.category,
    target_qty: poolData.target_qty,
    joined_qty: 1,
    base_price: poolData.base_price,
    final_price: tier.tierPrice,
    discount_percentage: tier.discountPct,
    tier_label: tier.tierLabel,
    deadline: poolData.deadline,
    status: "open"
  };
  extraPools.push(newPool);
  setJSON(STORAGE_KEYS.EXTRA_POOLS, extraPools);
  return newPool;
}

// 7. Fetch All Submitted Dealer Bids from FastAPI (GET /api/admin/bids)
async function fetchBids() {
  try {
    const res = await fetch(`${API_BASE}/admin/bids`, {
      headers: authHeaders()
    });
    if (res.ok) {
      const bids = await res.json();
      return bids.map(b => ({
        id: b.bid_id ?? b.id,
        pool_id: b.pool_id,
        dealer_id: b.dealer_id,
        dealer_name: b.dealer_name,
        offered_price: b.offered_price,
        min_qty: b.min_qty,
        delivery_days: typeof b.delivery_days === "number" ? `${b.delivery_days} Days` : b.delivery_days,
        notes: b.notes || "",
        status: b.status || "pending"
      }));
    }
  } catch (err) {
    console.warn("GET /api/admin/bids failed:", err);
  }
  return [];
}

// 8. Approve Winning Offer & Publish Pool to Buyers (PATCH /api/admin/bids/{bid_id}/approve)
async function approveBidAPI(bidId, poolId, adminNote) {
  const res = await fetch(`${API_BASE}/admin/bids/${bidId}/approve`, {
    method: "PATCH",
    headers: authHeaders(true),
    body: JSON.stringify({ note: adminNote })
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to approve and publish bid");
  }
  return await res.json();
}

// 9. Monitor Published Offers & Buyer Acceptance / Rejection (GET /api/admin/offers)
async function fetchPublishedOffers() {
  try {
    const res = await fetch(`${API_BASE}/admin/offers`, {
      headers: authHeaders()
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn("GET /api/admin/offers failed:", err);
  }
  return [];
}
