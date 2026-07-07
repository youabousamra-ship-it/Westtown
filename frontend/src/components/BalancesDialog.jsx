import { useState } from "react";
import { api, money, formatApiErrorDetail } from "@/lib/apiClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Wallet, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { todayStr } from "@/lib/shifts";
import { toast } from "sonner";

const TYPE_LABEL = {
  equipment: "Equipment",
  damage: "Damage",
  adjustment: "Charge",
  payment: "Payment",
  loan: "Cash Loan",
};

export default function BalancesDialog({ driverSuggestions = [] }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const [driver, setDriver] = useState("");
  const [kind, setKind] = useState("payment"); // payment | adjustment
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get("/balances");
      setData(r.data);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
    setLoading(false);
  };

  const onOpenChange = (v) => {
    setOpen(v);
    if (v) load();
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!driver.trim() || !(parseFloat(amount) > 0)) return;
    try {
      await api.post("/charges", {
        driver_name: driver.trim(),
        charge_type: kind,
        description: desc.trim() || (kind === "payment" ? "Payment" : "Charge"),
        amount: parseFloat(amount),
        date: todayStr(),
      });
      toast.success(kind === "payment" ? "Payment recorded" : "Charge added");
      setDriver("");
      setAmount("");
      setDesc("");
      load();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
  };

  const suggestions = [...new Set([...(driverSuggestions || []), ...((data?.rows || []).map((r) => r.driver_name))])].sort();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          data-testid="open-balances-btn"
          className="inline-flex items-center gap-1.5 border border-zinc-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-zinc-800 transition-colors"
        >
          <Wallet className="h-3.5 w-3.5" /> Driver Bills
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300 max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-display">Driver Bills / Balances</DialogTitle>
          <DialogDescription>
            What each driver owes the office (equipment, damages, cash loans) minus what they've
            paid back. Record a Friday payment to subtract, or add a charge.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="grid grid-cols-12 gap-2 items-end bg-zinc-50 border border-zinc-200 p-3">
          <div className="col-span-4">
            <label className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Driver</label>
            <input
              data-testid="balance-driver-input"
              list="balance-driver-list"
              className="mt-1 w-full bg-white border border-zinc-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={driver}
              onChange={(e) => setDriver(e.target.value)}
              placeholder="Driver"
            />
            <datalist id="balance-driver-list">
              {suggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
          <div className="col-span-3">
            <label className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Type</label>
            <select
              data-testid="balance-kind-select"
              className="mt-1 w-full bg-white border border-zinc-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="payment">Payment (−)</option>
              <option value="adjustment">Charge (+)</option>
            </select>
          </div>
          <div className="col-span-3">
            <label className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Amount</label>
            <input
              data-testid="balance-amount-input"
              type="number"
              step="0.01"
              className="mt-1 w-full bg-white border border-zinc-300 px-2 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <button
            data-testid="balance-submit-btn"
            type="submit"
            className="col-span-2 bg-zinc-900 text-white py-2 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors"
          >
            Add
          </button>
          <input
            data-testid="balance-desc-input"
            className="col-span-12 bg-white border border-zinc-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Note (optional)"
          />
        </form>

        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">Outstanding</span>
          <span className="font-mono font-bold text-lg text-orange-600" data-testid="total-outstanding">
            {money(data?.total_outstanding || 0)}
          </span>
        </div>

        <div className="border border-zinc-200 max-h-[50vh] overflow-y-auto divide-y divide-zinc-100" data-testid="balances-list">
          {loading && <div className="p-6 text-center text-zinc-400"><Loader2 className="h-5 w-5 animate-spin inline" /></div>}
          {!loading && (!data || data.rows.length === 0) && (
            <div className="p-6 text-center text-zinc-400 text-sm">No driver balances yet.</div>
          )}
          {data?.rows?.map((r) => (
            <div key={r.driver_name} data-testid={`balance-row-${r.driver_name}`}>
              <button
                onClick={() => setExpanded(expanded === r.driver_name ? null : r.driver_name)}
                className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-zinc-50 transition-colors text-left"
              >
                <span className="flex items-center gap-1.5 font-semibold text-sm text-zinc-900">
                  {expanded === r.driver_name ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  {r.driver_name}
                </span>
                <span className="flex items-center gap-4 text-sm font-mono">
                  <span className="text-zinc-400 hidden sm:inline">+{money(r.charges)} / −{money(r.payments)}</span>
                  <span className={`font-bold ${r.balance > 0 ? "text-orange-600" : "text-green-600"}`}>
                    {money(r.balance)}
                  </span>
                </span>
              </button>
              {expanded === r.driver_name && (
                <div className="bg-zinc-50 px-3 py-2 border-t border-zinc-100 divide-y divide-zinc-100">
                  {r.ledger.map((l, i) => (
                    <div key={l.id || `${l.date}-${l.charge_type}-${l.amount}-${i}`} className="flex items-center justify-between py-1.5 text-xs">
                      <span className="text-zinc-600">
                        <span className="font-mono text-zinc-400">{l.date}</span>{" "}
                        <span className="font-bold uppercase">{TYPE_LABEL[l.charge_type] || l.charge_type}</span>{" "}
                        {l.description}
                      </span>
                      <span className={`font-mono ${l.charge_type === "payment" ? "text-green-600" : "text-zinc-700"}`}>
                        {l.charge_type === "payment" ? "−" : "+"}{money(l.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
