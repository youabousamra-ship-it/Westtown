import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  apiGet,
  mutate,
  readCache,
  writeCache,
  subscribeSync,
  flushQueue,
} from "@/src/lib/api";
import { currentShiftKey, todayStr, ShiftKey } from "@/src/lib/shifts";
import { genId } from "@/src/lib/format";
import { useAuth } from "@/src/context/AuthContext";

export type PaymentMethod = "cash" | "card" | "check" | null;
export type Entry = {
  id: string;
  date: string;
  shift: string;
  entry_type: "cash_call" | "battery";
  driver_name: string;
  amount: number;
  customer_phone?: string;
  customer_name?: string;
  customer_email?: string;
  sms_opt_in?: boolean;
  email_opt_in?: boolean;
  battery_group?: string;
  provider?: string;
  ticket?: string;
  service?: string;
  payment_method: PaymentMethod;
  status: "open" | "paid" | "canceled";
  turned_in?: boolean;
  pending?: boolean;
  base_amount?: number;
  extra_equipment?: number;
  second_truck?: number;
  tire_plug?: number;
  deadhead_miles?: number;
  deadhead_amount?: number;
  tax_applied?: boolean;
  tax_amount?: number;
  card_fee?: boolean;
  reassignments?: { from: string; to: string; reason: string; at: string; by: string }[];
  reassign_reason?: string;
};

export type Totals = {
  total_sales: number;
  cash_total: number;
  card_total: number;
  check_total: number;
  card_fee_total: number;
  card_charged_total: number;
  battery_total: number;
  cash_call_total: number;
  unmarked_count: number;
  canceled_count: number;
  owed_total: number;
  turned_in_total: number;
};
export type Summary = {
  totals: Totals;
  drivers: { driver_name: string; sales: number; owes: number }[];
  providers: { provider: string; total: number }[];
};
export type Payout = {
  id: string;
  payout_type: "loan" | "supplies" | "other";
  recipient?: string;
  description?: string;
  amount: number;
};
export type NamedItem = { id: string; name: string; price?: number };

type LedgerState = {
  date: string;
  shift: "all" | ShiftKey;
  setDate: (d: string) => void;
  setShift: (s: "all" | ShiftKey) => void;
  entries: Entry[];
  summary: Summary | null;
  payouts: Payout[];
  providers: NamedItem[];
  services: NamedItem[];
  equipment: NamedItem[];
  driverNames: string[];
  driverSuggestions: string[];
  loading: boolean;
  offline: boolean;
  load: () => Promise<void>;
  createCall: (
    payload: Partial<Entry> & { entry_type: "cash_call" | "battery" },
    paymentMethod: PaymentMethod
  ) => Promise<{ queued: boolean }>;
  markEntry: (id: string, updates: Partial<Entry>) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  deletePayout: (id: string) => Promise<void>;
  reloadRefs: () => Promise<void>;
};

const Ctx = createContext<LedgerState>({} as LedgerState);

export function LedgerProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [date, setDate] = useState(todayStr());
  const [shift, setShift] = useState<"all" | ShiftKey>(currentShiftKey());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [providers, setProviders] = useState<NamedItem[]>([]);
  const [services, setServices] = useState<NamedItem[]>([]);
  const [equipment, setEquipment] = useState<NamedItem[]>([]);
  const [driverNames, setDriverNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);

  const params = useMemo(() => ({ date, shift }), [date, shift]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [e, s, p] = await Promise.all([
        apiGet<Entry[]>("/entries", params),
        apiGet<Summary>("/summary", params),
        apiGet<Payout[]>("/payouts", params),
      ]);
      setEntries(e.data || []);
      setSummary(s.data);
      setPayouts(p.data || []);
      setOffline(e.offline || s.offline || p.offline);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [params]);

  const reloadRefs = useCallback(async () => {
    try {
      const [pr, sv, eq, dn] = await Promise.all([
        apiGet<NamedItem[]>("/providers"),
        apiGet<NamedItem[]>("/services"),
        apiGet<NamedItem[]>("/equipment"),
        apiGet<string[]>("/driver-names"),
      ]);
      setProviders(pr.data || []);
      setServices(sv.data || []);
      setEquipment(eq.data || []);
      setDriverNames(dn.data || []);
    } catch {
      /* offline: keep last */
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  useEffect(() => {
    if (user) reloadRefs();
  }, [user, reloadRefs]);

  // Refresh when the offline queue drains.
  useEffect(() => {
    const unsub = subscribeSync(() => {
      load();
      reloadRefs();
    });
    return () => {
      unsub();
    };
  }, [load, reloadRefs]);

  const persistEntries = useCallback(
    async (next: Entry[]) => {
      setEntries(next);
      await writeCache("/entries", params, next);
    },
    [params]
  );

  const createCall: LedgerState["createCall"] = async (payload, paymentMethod) => {
    const shiftVal = shift === "all" ? currentShiftKey() : shift;
    const tmpId = `__local_${genId()}`;
    const body = {
      driver_name: payload.driver_name?.trim() || "",
      amount: Number(payload.amount) || 0,
      base_amount: payload.entry_type === "battery" ? undefined : Number(payload.base_amount) || 0,
      extra_equipment: payload.entry_type === "battery" ? 0 : Number(payload.extra_equipment) || 0,
      second_truck: payload.entry_type === "battery" ? 0 : Number(payload.second_truck) || 0,
      tire_plug: payload.entry_type === "battery" ? 0 : Number(payload.tire_plug) || 0,
      deadhead_miles: payload.entry_type === "battery" ? 0 : Number(payload.deadhead_miles) || 0,
      tax_applied: payload.entry_type === "battery" ? false : !!payload.tax_applied,
      card_fee: payload.card_fee === false ? false : true,
      service: payload.entry_type === "battery" ? "" : payload.service || "",
      provider: payload.entry_type === "battery" ? "" : payload.provider || "",
      customer_phone: (payload.customer_phone || "").trim(),
      customer_name: payload.entry_type === "battery" ? "" : (payload.customer_name || "").trim(),
      customer_email: payload.entry_type === "battery" ? "" : (payload.customer_email || "").trim(),
      sms_opt_in: payload.entry_type === "battery" ? false : !!payload.sms_opt_in,
      email_opt_in: payload.entry_type === "battery" ? false : !!payload.email_opt_in,
      ticket: payload.entry_type === "battery" ? "" : (payload.ticket || "").trim(),
      battery_group: payload.entry_type === "battery" ? (payload.battery_group || "").trim() : "",
      entry_type: payload.entry_type,
      date,
      shift: shiftVal,
    };

    // Optimistic local entry so the dispatcher sees it instantly.
    const optimistic: Entry = {
      id: tmpId,
      ...body,
      payment_method: paymentMethod,
      status: paymentMethod ? "paid" : "open",
      turned_in: false,
      pending: true,
    } as Entry;
    await persistEntries([optimistic, ...entries]);

    const r1 = await mutate("POST", "/entries", body, { localRef: tmpId });
    if (!r1.queued && r1.data?.id) {
      if (paymentMethod) {
        await mutate("PATCH", `/entries/${r1.data.id}`, { payment_method: paymentMethod });
      }
      await load();
      reloadRefs();
      return { queued: false };
    }
    // Offline: queue the follow-up payment referencing the temp id.
    if (paymentMethod) {
      await mutate("PATCH", `/entries/${tmpId}`, { payment_method: paymentMethod });
    }
    return { queued: true };
  };

  const markEntry: LedgerState["markEntry"] = async (id, updates) => {
    const next = entries.map((e) => {
      if (e.id !== id) return e;
      const merged = { ...e, ...updates } as Entry;
      if (updates.payment_method) merged.status = "paid";
      if (updates.status) merged.status = updates.status;
      return merged;
    });
    await persistEntries(next);
    const r = await mutate("PATCH", `/entries/${id}`, updates);
    if (!r.queued) {
      await load();
    }
  };

  const deleteEntry: LedgerState["deleteEntry"] = async (id) => {
    await persistEntries(entries.filter((e) => e.id !== id));
    const r = await mutate("DELETE", `/entries/${id}`);
    if (!r.queued) await load();
  };

  const deletePayout: LedgerState["deletePayout"] = async (id) => {
    setPayouts((p) => p.filter((x) => x.id !== id));
    const r = await mutate("DELETE", `/payouts/${id}`);
    if (!r.queued) await load();
  };

  const driverSuggestions = useMemo(
    () => [...new Set(entries.map((e) => e.driver_name).filter(Boolean))].sort(),
    [entries]
  );

  const value: LedgerState = {
    date,
    shift,
    setDate,
    setShift,
    entries,
    summary,
    payouts,
    providers,
    services,
    equipment,
    driverNames,
    driverSuggestions,
    loading,
    offline,
    load,
    createCall,
    markEntry,
    deleteEntry,
    deletePayout,
    reloadRefs,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLedger = () => useContext(Ctx);

// Try to flush any queued writes (used on manual retry).
export async function trySync() {
  await flushQueue();
}
