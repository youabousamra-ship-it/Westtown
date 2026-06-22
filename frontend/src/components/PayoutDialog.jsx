import { useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/apiClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { HandCoins, UserCog, Package, MoreHorizontal, Loader2 } from "lucide-react";
import { toast } from "sonner";

const TYPES = [
  { key: "loan", label: "Loan", icon: UserCog, note: "Employee borrows cash (added to their bill)" },
  { key: "supplies", label: "Supplies", icon: Package, note: "Cash to buy supplies" },
  { key: "other", label: "Other", icon: MoreHorizontal, note: "Pay out to someone else" },
];

export default function PayoutDialog({ driverSuggestions = [], date, shift, onCreated }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("loan");
  const [recipient, setRecipient] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!(parseFloat(amount) > 0)) return;
    if (type === "loan" && !recipient.trim()) {
      toast.error("Loans need the employee name");
      return;
    }
    setSaving(true);
    try {
      await api.post("/payouts", {
        payout_type: type,
        recipient: recipient.trim(),
        description: description.trim(),
        amount: parseFloat(amount),
        date,
        shift,
      });
      toast.success("Payout recorded");
      setRecipient("");
      setDescription("");
      setAmount("");
      setOpen(false);
      onCreated && onCreated();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
    setSaving(false);
  };

  const active = TYPES.find((t) => t.key === type);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          data-testid="open-payout-btn"
          className="w-full inline-flex items-center justify-center gap-2 border border-zinc-300 bg-white px-4 py-3 text-sm font-bold uppercase tracking-wide text-zinc-800 hover:bg-zinc-50 transition-colors"
        >
          <HandCoins className="h-4 w-4" /> Cash Payout
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300">
        <DialogHeader>
          <DialogTitle className="font-display">Cash Payout</DialogTitle>
          <DialogDescription>
            Record cash leaving the drawer — an employee loan, buying supplies, or paying someone
            else.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-3 gap-0 border border-zinc-300">
            {TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                data-testid={`payout-type-${t.key}`}
                onClick={() => setType(t.key)}
                className={`py-2 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1 transition-colors ${
                  type === t.key ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
                } ${t.key !== "loan" ? "border-l border-zinc-300" : ""}`}
              >
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-zinc-500">{active?.note}</p>

          <div>
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
              {type === "loan" ? "Employee" : "Paid to (optional)"}
            </label>
            <input
              data-testid="payout-recipient-input"
              list="payout-recipient-list"
              className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={type === "loan" ? "Employee name" : "Name / store"}
            />
            <datalist id="payout-recipient-list">
              {driverSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>

          <input
            data-testid="payout-description-input"
            className="w-full bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What for (note)"
          />

          <div>
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">Amount</label>
            <input
              data-testid="payout-amount-input"
              type="number"
              step="0.01"
              className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </div>

          <button
            data-testid="payout-submit-btn"
            type="submit"
            disabled={saving}
            className="w-full bg-zinc-900 text-white px-4 py-3 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Record Payout
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
