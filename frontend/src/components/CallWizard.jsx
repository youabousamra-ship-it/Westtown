import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { money } from "@/lib/apiClient";
import {
  User,
  DollarSign,
  Wrench,
  Radio,
  Phone,
  Hash,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CreditCard,
  ScrollText,
  Clock,
  Check,
  BatteryCharging,
  Loader2,
} from "lucide-react";

const CASH_STEPS = ["driver", "amount", "service", "source", "phone", "ticket", "payment"];
const BATTERY_STEPS = ["driver", "amount", "payment"];

const STEP_META = {
  driver: { title: "Who's the driver?", icon: User },
  amount: { title: "How much?", icon: DollarSign },
  service: { title: "What service?", icon: Wrench },
  source: { title: "Where's the call from?", icon: Radio },
  phone: { title: "Customer phone?", icon: Phone },
  ticket: { title: "Ticket / Call #?", icon: Hash },
  payment: { title: "How was it paid?", icon: Banknote },
};

const empty = {
  driver_name: "",
  amount: "",
  service: "",
  provider: "",
  customer_phone: "",
  ticket: "",
};

export default function CallWizard({ open, mode, onClose, onCreate, providers = [], services = [], driverNames = [] }) {
  const steps = mode === "battery" ? BATTERY_STEPS : CASH_STEPS;
  const [idx, setIdx] = useState(0);
  const [data, setData] = useState(empty);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setIdx(0);
      setData(empty);
      setSaving(false);
    }
  }, [open, mode]);

  const step = steps[idx];
  const meta = STEP_META[step];
  const set = (k, v) => setData((d) => ({ ...d, [k]: v }));

  const next = () => setIdx((i) => Math.min(i + 1, steps.length - 1));
  const back = () => setIdx((i) => Math.max(i - 1, 0));

  const submit = async (paymentMethod) => {
    setSaving(true);
    await onCreate(
      {
        driver_name: data.driver_name.trim(),
        amount: parseFloat(data.amount) || 0,
        service: mode === "battery" ? "" : data.service,
        provider: mode === "battery" ? "" : data.provider,
        customer_phone: data.customer_phone.trim(),
        ticket: mode === "battery" ? "" : data.ticket.trim(),
        entry_type: mode === "battery" ? "battery" : "cash_call",
      },
      paymentMethod
    );
    setSaving(false);
    onClose();
  };

  const canNext = step === "driver" ? data.driver_name.trim().length > 0 : true;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300 max-w-md" data-testid="call-wizard">
        <DialogHeader>
          <DialogDescription className="flex items-center justify-between text-xs font-bold uppercase tracking-wide">
            <span className={mode === "battery" ? "text-amber-600" : "text-zinc-500"}>
              {mode === "battery" ? "Battery Sale" : "Cash Call"}
            </span>
            <span className="text-zinc-400">Step {idx + 1} of {steps.length}</span>
          </DialogDescription>
          <DialogTitle className="font-display flex items-center gap-2 text-2xl">
            {meta.icon && <meta.icon className="h-6 w-6 text-zinc-400" />}
            {meta.title}
          </DialogTitle>
        </DialogHeader>

        {/* progress bar */}
        <div className="h-1 w-full bg-zinc-100">
          <div
            className="h-1 bg-amber-400 transition-all"
            style={{ width: `${((idx + 1) / steps.length) * 100}%` }}
          />
        </div>

        <div className="min-h-[180px] py-2">
          {step === "driver" && (
            <div className="space-y-3">
              <input
                data-testid="wizard-driver-input"
                autoFocus
                className="w-full bg-white border border-zinc-300 px-3 py-3 text-lg focus:outline-none focus:ring-2 focus:ring-zinc-900"
                placeholder="Type driver name"
                value={data.driver_name}
                onChange={(e) => set("driver_name", e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && canNext && next()}
              />
              {driverNames.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {driverNames.map((n) => (
                    <button
                      key={n}
                      data-testid={`wizard-driver-${n}`}
                      onClick={() => {
                        set("driver_name", n);
                        setIdx((i) => i + 1);
                      }}
                      className="px-3 py-2 border border-zinc-300 text-sm font-medium hover:bg-zinc-900 hover:text-white transition-colors"
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === "amount" && (
            <div className="space-y-3">
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
                <input
                  data-testid="wizard-amount-input"
                  autoFocus
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  className="w-full bg-white border border-zinc-300 pl-10 pr-3 py-3 text-2xl font-mono font-bold focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  placeholder="0.00"
                  value={data.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && next()}
                />
              </div>
              {mode !== "battery" && services.length > 0 && (
                <>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">
                    Or tap a service to fill the price
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {services.map((s) => (
                      <button
                        key={s.id || s.name}
                        data-testid={`wizard-service-fill-${s.name}`}
                        onClick={() => {
                          set("amount", String(s.price));
                          set("service", s.name);
                        }}
                        className={`px-2 py-2 border text-left text-sm transition-colors ${
                          data.service === s.name
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-zinc-300 hover:bg-zinc-50"
                        }`}
                      >
                        <div className="font-medium leading-tight">{s.name}</div>
                        <div className="font-mono text-xs opacity-70">{money(s.price)}+</div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {step === "service" && (
            <div className="grid grid-cols-2 gap-2">
              {services.map((s) => (
                <button
                  key={s.id || s.name}
                  data-testid={`wizard-service-${s.name}`}
                  onClick={() => {
                    set("service", s.name);
                    next();
                  }}
                  className={`px-3 py-3 border text-sm font-medium transition-colors ${
                    data.service === s.name
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-300 hover:bg-zinc-50"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {step === "source" && (
            <div className="flex flex-wrap gap-2">
              {providers.map((p) => (
                <button
                  key={p.id || p.name}
                  data-testid={`wizard-source-${p.name}`}
                  onClick={() => {
                    set("provider", p.name);
                    next();
                  }}
                  className={`px-3 py-2.5 border text-sm font-medium transition-colors ${
                    data.provider === p.name
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-300 hover:bg-zinc-50"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {step === "phone" && (
            <input
              data-testid="wizard-phone-input"
              autoFocus
              className="w-full bg-white border border-zinc-300 px-3 py-3 text-lg focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="Customer phone (optional)"
              value={data.customer_phone}
              onChange={(e) => set("customer_phone", e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && next()}
            />
          )}

          {step === "ticket" && (
            <input
              data-testid="wizard-ticket-input"
              autoFocus
              className="w-full bg-white border border-zinc-300 px-3 py-3 text-lg font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="Ticket / Call # (optional)"
              value={data.ticket}
              onChange={(e) => set("ticket", e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && next()}
            />
          )}

          {step === "payment" && (
            <div className="space-y-4">
              <div className="text-center py-2 border border-zinc-200 bg-zinc-50">
                <div className="text-xs uppercase tracking-wide text-zinc-400">
                  {data.driver_name} {data.service ? `· ${data.service}` : ""}
                </div>
                <div className="font-mono font-black text-3xl text-zinc-900">
                  {money(parseFloat(data.amount) || 0)}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  data-testid="wizard-pay-cash"
                  onClick={() => submit("cash")}
                  disabled={saving}
                  className="flex flex-col items-center gap-1 py-4 border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition-colors disabled:opacity-50"
                >
                  <Banknote className="h-5 w-5" />
                  <span className="text-xs font-bold uppercase">Cash</span>
                </button>
                <button
                  data-testid="wizard-pay-card"
                  onClick={() => submit("card")}
                  disabled={saving}
                  className="flex flex-col items-center gap-1 py-4 border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50"
                >
                  <CreditCard className="h-5 w-5" />
                  <span className="text-xs font-bold uppercase">Card</span>
                </button>
                <button
                  data-testid="wizard-pay-check"
                  onClick={() => submit("check")}
                  disabled={saving}
                  className="flex flex-col items-center gap-1 py-4 border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors disabled:opacity-50"
                >
                  <ScrollText className="h-5 w-5" />
                  <span className="text-xs font-bold uppercase">Check</span>
                </button>
              </div>
              <button
                data-testid="wizard-pay-later"
                onClick={() => submit(null)}
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-3 border border-zinc-300 text-zinc-600 hover:bg-zinc-50 transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                Add unmarked — mark payment later
              </button>
            </div>
          )}
        </div>

        {/* footer nav */}
        {step !== "payment" && (
          <div className="flex items-center justify-between border-t border-zinc-200 pt-3">
            <button
              data-testid="wizard-back"
              onClick={back}
              disabled={idx === 0}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm font-bold uppercase tracking-wide text-zinc-500 hover:text-zinc-900 transition-colors disabled:opacity-30"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <div className="flex items-center gap-2">
              {["service", "source", "phone", "ticket"].includes(step) && (
                <button
                  data-testid="wizard-skip"
                  onClick={next}
                  className="px-3 py-2 text-sm font-bold uppercase tracking-wide text-zinc-400 hover:text-zinc-700 transition-colors"
                >
                  Skip
                </button>
              )}
              <button
                data-testid="wizard-next"
                onClick={next}
                disabled={!canNext}
                className="inline-flex items-center gap-1 bg-zinc-900 text-white px-5 py-2.5 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors disabled:opacity-40"
              >
                {mode === "battery" && step === "amount" ? "Review" : "Next"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
