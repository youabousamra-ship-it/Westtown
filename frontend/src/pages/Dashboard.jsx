import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLedger } from "@/hooks/useLedger";
import { logError } from "@/lib/logger";
import { SHIFTS, currentShiftKey, todayStr, prettyDate } from "@/lib/shifts";
import CallWizard from "@/components/CallWizard";
import EntriesTable from "@/components/EntriesTable";
import SummaryPanel from "@/components/SummaryPanel";
import ProvidersDialog from "@/components/ProvidersDialog";
import ServicesDialog from "@/components/ServicesDialog";
import EquipmentDialog from "@/components/EquipmentDialog";
import ChargeDialog from "@/components/ChargeDialog";
import PayoutDialog from "@/components/PayoutDialog";
import PayoutsPanel from "@/components/PayoutsPanel";
import PaydayDialog from "@/components/PaydayDialog";
import BalancesDialog from "@/components/BalancesDialog";
import DirectoryDialog from "@/components/DirectoryDialog";
import StaffDialog from "@/components/StaffDialog";
import ReminderModal from "@/components/ReminderModal";
import {
  Truck,
  LogOut,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CalendarDays,
  BellRing,
  Phone,
  BatteryCharging,
} from "lucide-react";

const REMINDER_MINUTES = 30;
const REMINDER_MS = REMINDER_MINUTES * 60 * 1000;

export default function Dashboard() {
  const { user, logout } = useAuth();
  const {
    date, setDate, shift, setShift,
    entries, summary, payouts, providers, services, equipment, driverNames,
    load, createCall, markEntry, deleteEntry,
    addProvider, deleteProvider, addService, deleteService,
    addEquipment, deleteEquipment, deletePayout,
  } = useLedger();
  const [reminderOpen, setReminderOpen] = useState(false);
  const [wizard, setWizard] = useState({ open: false, mode: "cash_call" });

  const openEntries = useMemo(() => entries.filter((e) => e.status === "open"), [entries]);
  const driverSuggestions = useMemo(
    () => [...new Set(entries.map((e) => e.driver_name).filter(Boolean))].sort(),
    [entries]
  );
  const openRef = useRef(openEntries);
  openRef.current = openEntries;

  // Every 30 minutes, nag dispatch to close out any unmarked calls.
  useEffect(() => {
    const id = setInterval(() => {
      const open = openRef.current;
      if (open.length > 0) {
        setReminderOpen(true);
        try {
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("Westtown Towing — close out your calls", {
              body: `${open.length} call(s) still need a payment marked.`,
            });
          }
        } catch (e) {
          logError("Notification failed:", e);
        }
      }
    }, REMINDER_MS);
    return () => clearInterval(id);
  }, []);

  const shiftDate = (days) => {
    const [y, m, d] = date.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    setDate(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
        dt.getDate()
      ).padStart(2, "0")}`
    );
  };

  const unmarked = summary?.totals?.unmarked_count || 0;
  const isToday = date === todayStr();

  return (
    <div className="min-h-screen bg-zinc-50">
      {/* Header */}
      <header className="bg-zinc-900 text-white sticky top-0 z-30">
        <div className="px-4 md:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 bg-amber-400 text-zinc-900 flex items-center justify-center">
              <Truck className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div>
              <div className="font-display font-black text-base tracking-tight leading-none">
                WESTTOWN TOWING
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400">
                Cash Sheet
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:block text-sm text-zinc-300">
              {user?.name} <span className="text-zinc-500">· {user?.role}</span>
            </span>
            {user?.role === "owner" && <PaydayDialog />}
            {user?.role === "owner" && <BalancesDialog driverSuggestions={driverSuggestions} />}
            {user?.role === "owner" && <DirectoryDialog />}
            {user?.role === "owner" && <StaffDialog currentUserId={user.id} />}
            <button
              data-testid="logout-btn"
              onClick={logout}
              className="inline-flex items-center gap-1.5 border border-zinc-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" /> Out
            </button>
          </div>
        </div>
      </header>

      {/* Controls bar */}
      <div className="bg-white border-b border-zinc-200">
        <div className="px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Date nav */}
          <div className="flex items-center gap-2">
            <button
              data-testid="prev-day"
              onClick={() => shiftDate(-1)}
              className="border border-zinc-300 p-2 hover:bg-zinc-50 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 border border-zinc-300 px-3 py-2">
              <CalendarDays className="h-4 w-4 text-zinc-500" />
              <input
                data-testid="date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="text-sm font-mono bg-transparent focus:outline-none"
              />
            </div>
            <button
              data-testid="next-day"
              onClick={() => shiftDate(1)}
              className="border border-zinc-300 p-2 hover:bg-zinc-50 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {!isToday && (
              <button
                data-testid="today-btn"
                onClick={() => setDate(todayStr())}
                className="text-xs font-bold uppercase tracking-wide text-amber-600 hover:text-amber-700 px-2"
              >
                Today
              </button>
            )}
            <span className="hidden md:block text-sm text-zinc-500 ml-1">{prettyDate(date)}</span>
          </div>

          {/* Shift tabs */}
          <div className="flex items-center gap-2">
            <div className="flex border border-zinc-300">
              <button
                data-testid="shift-all"
                onClick={() => setShift("all")}
                className={`px-3 py-2 text-xs font-bold uppercase tracking-wide transition-colors ${
                  shift === "all" ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                Full Day
              </button>
              {SHIFTS.map((s) => (
                <button
                  key={s.key}
                  data-testid={`shift-${s.key}`}
                  onClick={() => setShift(s.key)}
                  className={`px-3 py-2 text-xs font-bold uppercase tracking-wide border-l border-zinc-300 transition-colors ${
                    shift === s.key ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <ProvidersDialog
              providers={providers}
              onAdd={addProvider}
              onDelete={deleteProvider}
            />
            <ServicesDialog
              services={services}
              onAdd={addService}
              onDelete={deleteService}
            />
            <EquipmentDialog
              equipment={equipment}
              onAdd={addEquipment}
              onDelete={deleteEquipment}
            />
          </div>
        </div>
      </div>

      {/* Unmarked banner */}
      {unmarked > 0 && (
        <div
          data-testid="unmarked-banner"
          className="bg-red-600 text-white px-4 md:px-6 py-3 flex flex-wrap items-center gap-3"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 animate-pulse" />
          <span className="font-display font-bold text-sm md:text-base flex-1 min-w-0">
            {unmarked} call{unmarked > 1 ? "s" : ""} still UNMARKED — mark Cash / Card / Check /
            Canceled before shift change so drivers get paid right.
          </span>
          <button
            data-testid="review-unmarked-btn"
            onClick={() => setReminderOpen(true)}
            className="inline-flex items-center gap-1.5 bg-white text-red-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-red-50 transition-colors shrink-0"
          >
            <BellRing className="h-3.5 w-3.5" /> Review &amp; mark now
          </button>
        </div>
      )}

      {/* Main grid */}
      <main className="px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 flex flex-col gap-6">
          <div className="bg-white border border-zinc-200 shadow-sm">
            <div className="bg-zinc-900 text-white px-4 py-3 flex items-center gap-2">
              <Phone className="h-4 w-4 text-amber-400" />
              <h3 className="font-display font-bold text-sm uppercase tracking-wide">
                Phone Rings? Log It
              </h3>
            </div>
            <div className="p-4 grid grid-cols-1 gap-3">
              <button
                data-testid="start-cashcall-btn"
                onClick={() => setWizard({ open: true, mode: "cash_call" })}
                className="flex items-center justify-center gap-2 bg-amber-400 text-zinc-900 px-4 py-5 text-base font-black uppercase tracking-wide hover:bg-amber-300 transition-colors"
              >
                <Phone className="h-5 w-5" /> Cash Call
              </button>
              <button
                data-testid="start-battery-btn"
                onClick={() => setWizard({ open: true, mode: "battery" })}
                className="flex items-center justify-center gap-2 border border-zinc-300 px-4 py-3 text-sm font-bold uppercase tracking-wide text-zinc-800 hover:bg-zinc-50 transition-colors"
              >
                <BatteryCharging className="h-4 w-4" /> Battery Sale
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <ChargeDialog equipment={equipment} driverSuggestions={driverSuggestions} />
            <PayoutDialog
              driverSuggestions={driverSuggestions}
              date={date}
              shift={shift === "all" ? currentShiftKey() : shift}
              onCreated={load}
            />
          </div>
          <PayoutsPanel payouts={payouts} onDelete={deletePayout} />
          <div className="hidden lg:block">
            <SummaryPanel summary={summary} />
          </div>
        </aside>

        <section className="lg:col-span-9 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg tracking-tight text-zinc-900">
              {shift === "all" ? "Full Day Sheet" : SHIFTS.find((s) => s.key === shift)?.full}
            </h2>
            <span className="text-sm text-zinc-500 font-mono">
              {entries.length} entr{entries.length === 1 ? "y" : "ies"}
            </span>
          </div>
          <EntriesTable entries={entries} onMark={markEntry} onDelete={deleteEntry} />
          <div className="lg:hidden">
            <SummaryPanel summary={summary} />
          </div>
        </section>
      </main>

      <ReminderModal
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        openEntries={openEntries}
        onMark={markEntry}
      />

      <CallWizard
        open={wizard.open}
        mode={wizard.mode}
        onClose={() => setWizard({ open: false, mode: wizard.mode })}
        onCreate={createCall}
        providers={providers}
        services={services}
        driverNames={[...new Set([...driverNames, ...driverSuggestions])].sort()}
      />
    </div>
  );
}
