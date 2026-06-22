import React, { createContext, useContext, useEffect, useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/apiClient";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = checking, false = no auth, obj = authed

  useEffect(() => {
    const token = localStorage.getItem("ft_token");
    if (!token) {
      setUser(false);
      return;
    }
    api
      .get("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => {
        localStorage.removeItem("ft_token");
        setUser(false);
      });
  }, []);

  const login = async (pin) => {
    try {
      const { data } = await api.post("/auth/login", { pin });
      localStorage.setItem("ft_token", data.access_token);
      setUser(data.user);
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        notFound: e.response?.status === 404,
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
      localStorage.setItem("ft_token", data.access_token);
      setUser(data.user);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: formatApiErrorDetail(e.response?.data?.detail) || e.message };
    }
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (e) {}
    localStorage.removeItem("ft_token");
    setUser(false);
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
