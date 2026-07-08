import { useCallback, useEffect, useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/apiClient";
import { logError } from "@/lib/logger";
import { currentShiftKey, todayStr } from "@/lib/shifts";
import { toast } from "sonner";

const sortByName = (a, b) => a.name.localeCompare(b.name);

// Owns all ledger data + write operations for the dashboard.
export function useLedger() {
  const [date, setDate] = useState(todayStr());
  const [shift, setShift] = useState(currentShiftKey());
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [providers, setProviders] = useState([]);
  const [services, setServices] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [driverNames, setDriverNames] = useState([]);

  const load = useCallback(async () => {
    try {
      const params = { date, shift };
      const [e, s, p] = await Promise.all([
        api.get("/entries", { params }),
        api.get("/summary", { params }),
        api.get("/payouts", { params }),
      ]);
      setEntries(e.data);
      setSummary(s.data);
      setPayouts(p.data);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed to load");
    }
  }, [date, shift]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get("/providers").then((r) => setProviders(r.data)).catch((e) => logError("providers", e));
    api.get("/services").then((r) => setServices(r.data)).catch((e) => logError("services", e));
    api.get("/equipment").then((r) => setEquipment(r.data)).catch((e) => logError("equipment", e));
    api.get("/driver-names").then((r) => setDriverNames(r.data)).catch((e) => logError("driver-names", e));
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch((e) => logError("notif perm", e));
    }
  }, []);

  const createCall = async (payload, paymentMethod) => {
    try {
      const shiftVal = shift === "all" ? currentShiftKey() : shift;
      const { data } = await api.post("/entries", { ...payload, date, shift: shiftVal });
      if (paymentMethod) {
        await api.patch(`/entries/${data.id}`, { payment_method: paymentMethod });
      }
      if (payload.driver_name && !driverNames.includes(payload.driver_name)) {
        setDriverNames((n) => [...n, payload.driver_name].sort());
      }
      toast.success(paymentMethod ? `Logged — paid ${paymentMethod}` : "Logged — mark payment later");
      load();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
  };

  const markEntry = async (id, updates) => {
    try {
      await api.patch(`/entries/${id}`, updates);
      load();
    } catch (err) {
      toast.error("Update failed");
    }
  };

  const deleteEntry = async (id) => {
    try {
      await api.delete(`/entries/${id}`);
      load();
    } catch (err) {
      toast.error("Delete failed");
    }
  };

  const addProvider = async (name) => {
    const r = await api.post("/providers", { name });
    setProviders((p) => (p.find((x) => x.name === r.data.name) ? p : [...p, r.data].sort(sortByName)));
  };

  const deleteProvider = async (id) => {
    await api.delete(`/providers/${id}`);
    setProviders((p) => p.filter((x) => x.id !== id));
  };

  const addService = async (name, price) => {
    const r = await api.post("/services", { name, price });
    setServices((s) => [...s.filter((x) => x.name !== r.data.name), r.data].sort(sortByName));
  };

  const deleteService = async (id) => {
    await api.delete(`/services/${id}`);
    setServices((s) => s.filter((x) => x.id !== id));
  };

  const addEquipment = async (name, price) => {
    const r = await api.post("/equipment", { name, price });
    setEquipment((s) => [...s.filter((x) => x.name !== r.data.name), r.data].sort(sortByName));
  };

  const deleteEquipment = async (id) => {
    await api.delete(`/equipment/${id}`);
    setEquipment((s) => s.filter((x) => x.id !== id));
  };

  const deletePayout = async (id) => {
    try {
      await api.delete(`/payouts/${id}`);
      load();
    } catch (err) {
      toast.error("Delete failed");
    }
  };

  return {
    date, setDate, shift, setShift,
    entries, summary, payouts, providers, services, equipment, driverNames,
    load, createCall, markEntry, deleteEntry,
    addProvider, deleteProvider, addService, deleteService,
    addEquipment, deleteEquipment, deletePayout,
  };
}
