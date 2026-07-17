import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { apiGet, mutate } from "@/src/lib/api";
import { useAuth } from "@/src/context/AuthContext";

export type Settings = {
  company_name: string;
  logo_base64: string;
  accent_color: string;
  phone: string;
  address: string;
  sales_tax_pct: number;
  card_fee_pct: number;
  deadhead_rate: number;
};

const DEFAULTS: Settings = {
  company_name: "West Town Towing",
  logo_base64: "",
  accent_color: "#5FBB2F",
  phone: "810-237-1100",
  address: "3830 Corunna Rd, Flint, MI 48532",
  sales_tax_pct: 0.06,
  card_fee_pct: 0.04,
  deadhead_rate: 3.5,
};

type Ctx = {
  settings: Settings;
  refresh: () => Promise<void>;
  save: (patch: Partial<Settings>) => Promise<boolean>;
};
const C = createContext<Ctx>({ settings: DEFAULTS, refresh: async () => {}, save: async () => false });

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

  const refresh = useCallback(async () => {
    try {
      const { data } = await apiGet<Settings>("/settings");
      setSettings({ ...DEFAULTS, ...data });
    } catch {
      /* keep defaults */
    }
  }, []);

  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);

  const save = async (patch: Partial<Settings>) => {
    const { data, queued } = await mutate("PUT", "/settings", patch);
    if (!queued && data) setSettings({ ...DEFAULTS, ...data });
    else setSettings((s) => ({ ...s, ...patch }));
    return !queued;
  };

  return <C.Provider value={{ settings, refresh, save }}>{children}</C.Provider>;
}

export const useSettings = () => useContext(C);
