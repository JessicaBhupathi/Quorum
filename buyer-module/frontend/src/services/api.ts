
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || ""
).replace(/\/$/, "");

export class APIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "APIError";
  }
}

async function request<T>(
  method: string,
  endpoint: string,
  token?: string,
  data?: unknown
): Promise<T> {
  const headers: HeadersInit = {
    Accept: "application/json",
  };

  if (data !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      credentials: "include",
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });

    let result: Record<string, unknown> = {};

    try {
      result = await response.json();
    } catch {
      result = {};
    }

    if (!response.ok) {
      const detail = result.detail ?? result.message ?? "Request failed";

      const message =
        typeof detail === "object" && detail !== null && "message" in detail
          ? String(detail.message)
          : String(detail);

      throw new APIError(`${message} (HTTP ${response.status})`);
    }

    return result as T;
  } catch (error) {
    if (error instanceof APIError) {
      throw error;
    }

    if (error instanceof TypeError) {
      throw new APIError(
        "Cannot connect to the Buyer backend. Make sure it is running on port 8001."
      );
    }

    throw new APIError(
      error instanceof Error
        ? `Network error: ${error.message}`
        : "An unexpected network error occurred."
    );
  }
}

export interface AuthResponse {
  access_token: string;
  user: {
    id?: string | number;
    name?: string;
    email?: string;
    role?: string;
    [key: string]: unknown;
  };
  message?: string;
}

export const api = {
  registerBuyer(name: string, email: string, password: string) {
    return request<AuthResponse>("POST", "/api/auth/register", undefined, {
      name,
      email,
      password,
      role: "buyer",
    });
  },

  loginBuyer(email: string, password: string) {
    return request<AuthResponse>("POST", "/api/auth/login", undefined, {
      email,
      password,
    });
  },

  getProducts(token: string) {
    return request<unknown>("GET", "/api/buyer/products", token);
  },

  getPools(token: string) {
    return request<unknown>("GET", "/api/buyer/pools", token);
  },

  joinPool(poolId: string | number, token: string) {
    return request<unknown>(
      "POST",
      `/api/buyer/pools/${encodeURIComponent(String(poolId))}/join`,
      token
    );
  },

  getJoinedPools(token: string) {
    return request<unknown>("GET", "/api/buyer/joined-pools", token);
  },
};
