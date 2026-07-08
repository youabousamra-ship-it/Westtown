import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/apiClient";
import { logError } from "@/lib/logger";

const AuthContext = createContext(null);

const HTTP_NOT_FOUND = 404;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = checking, false = no auth, obj = authed

  // Auth relies on the httpOnly `access_token` cookie set by the server.
  useEffect(() => {
    api
      .get("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => setUser(false));
  }, []);

  const login = async (pin) => {
    try {
      const { data } = await api.post("/auth/login", { pin });
      setUser(data.user);
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        notFound: e.response?.status === HTTP_NOT_FOUND,
        error: formatApiErrorDetail(e.response?.data?.detail) || e.message,
      };
    }
  };

  const register = async (name, pin) => {
    try {
      const { data } = await api.post("/auth/register", { name, pin });
      if (data.pending) {
        return { ok: true, pending: true, message: data.message };
      }
      setUser(data.user);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: formatApiErrorDetail(e.response?.data?.detail) || e.message };
    }
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      logError("Logout request failed:", e);
    }
    setUser(false);
  };

  const value = useMemo(() => ({ user, login, register, logout }), [user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
