import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiGet, mutate, setToken, clearToken, loadToken, errorMessage, ApiError } from "@/src/lib/api";

export type User = { id: string; name: string; role: "owner" | "dispatcher" };

export type RegisterInput = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  agreed: boolean;
  pin: string;
};

type AuthState = {
  user: User | null; // null while checking
  ready: boolean;
  login: (pin: string) => Promise<{ ok: boolean; notFound?: boolean; error?: string }>;
  register: (
    input: RegisterInput
  ) => Promise<{ ok: boolean; pending?: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
};

const Ctx = createContext<AuthState>({} as AuthState);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const t = await loadToken();
      if (t) {
        try {
          const { data } = await apiGet<User>("/auth/me");
          setUser(data);
        } catch {
          setUser(null);
        }
      }
      setReady(true);
    })();
  }, []);

  const login: AuthState["login"] = async (pin) => {
    try {
      const { data } = await mutate("POST", "/auth/login", { pin });
      if (!data) return { ok: false, error: "You're offline — connect to sign in." };
      await setToken(data.access_token);
      setUser(data.user);
      return { ok: true };
    } catch (e) {
      const err = e as ApiError;
      return { ok: false, notFound: err.status === 404, error: errorMessage(err) };
    }
  };

  const register: AuthState["register"] = async (input) => {
    try {
      const { data } = await mutate("POST", "/auth/register", {
        first_name: input.first_name,
        last_name: input.last_name,
        email: input.email,
        phone: input.phone,
        address: input.address,
        agreed: input.agreed,
        pin: input.pin,
      });
      if (!data) return { ok: false, error: "You're offline — connect to sign up." };
      if (data.pending) return { ok: true, pending: true };
      if (data.access_token) await setToken(data.access_token);
      if (data.user) setUser(data.user);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  };

  const logout = async () => {
    try {
      await mutate("POST", "/auth/logout");
    } catch {
      /* ignore */
    }
    await clearToken();
    setUser(null);
  };

  const deleteAccount: AuthState["deleteAccount"] = async () => {
    try {
      await mutate("DELETE", "/auth/me");
      await clearToken();
      setUser(null);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  };

  const value = useMemo(
    () => ({ user, ready, login, register, logout, deleteAccount }),
    [user, ready]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
