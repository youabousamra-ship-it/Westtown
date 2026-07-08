import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import WizardStepBody from "@/components/WizardStepBody";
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

        <WizardStepBody
          step={step}
          mode={mode}
          data={data}
          set={set}
          next={next}
          submit={submit}
          saving={saving}
          services={services}
          providers={providers}
          driverNames={driverNames}
          setIdx={setIdx}
          canNext={canNext}
        />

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
