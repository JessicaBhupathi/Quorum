import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { api, type AuthResponse } from "../services/api";

export interface BuyerUser {
  id?: string | number;
  name?: string;
  email?: string;
  role?: string;
  [key: string]: unknown;
}

interface AuthContextType {
  user: BuyerUser | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<string>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = "quorum_buyer_token";
const USER_KEY = "quorum_buyer_user";

function readStoredUser(): BuyerUser | null {
  try {
    const stored = localStorage.getItem(USER_KEY);
    return stored ? JSON.parse(stored) as BuyerUser : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(
    () => localStorage.getItem(TOKEN_KEY)
  );

  const [user, setUser] = useState<BuyerUser | null>(readStoredUser);

  async function login(email: string, password: string) {
    const response: AuthResponse = await api.loginBuyer(
      email.trim().toLowerCase(),
      password
    );

    if (!response.access_token || !response.user) {
      throw new Error("Invalid login response from backend.");
    }

    if (response.user.role?.toLowerCase() !== "buyer") {
      throw new Error("This portal is only for buyer accounts.");
    }

    localStorage.setItem(TOKEN_KEY, response.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(response.user));

    setToken(response.access_token);
    setUser(response.user);
  }

  async function register(
    name: string,
    email: string,
    password: string
  ): Promise<string> {
    const response = await api.registerBuyer(
      name.trim(),
      email.trim().toLowerCase(),
      password
    );

    return response.message || "Registration successful. Please log in.";
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);

    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}
