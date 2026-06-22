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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Receipt, Wrench, AlertTriangle, Loader2 } from "lucide-react";
import { todayStr } from "@/lib/shifts";
import { toast } from "sonner";

export default function ChargeDialog({ equipment = [], driverSuggestions = [] }) {
  const [open, setOpen] = useState(false);
  const [driver, setDriver] = useState("");
  const [type, setType] = useState("equipment");
  const [item, setItem] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [saving, setSaving] = useState(false);

  const pickItem = (name) => {
    setItem(name);
    setDescription(name);
    const eq = equipment.find((x) => x.name === name);
    if (eq && eq.price > 0 && (!amount || parseFloat(amount) === 0)) setAmount(String(eq.price));
  };

  const reset = () => {
    setDriver("");
    setItem("");
    setDescription("");
    setAmount("");
    setDate(todayStr());
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!driver.trim() || !(parseFloat(amount) > 0)) return;
    setSaving(true);
    try {
      await api.post("/charges", {
        driver_name: driver.trim(),
        charge_type: type,
        description: description.trim(),
        amount: parseFloat(amount),
        date,
      });
      toast.success(`Charged ${driver.trim()} ${type === "damage" ? "for damages" : "for equipment"}`);
      reset();
      setOpen(false);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          data-testid="open-charge-btn"
          className="w-full inline-flex items-center justify-center gap-2 border border-zinc-300 bg-white px-4 py-3 text-sm font-bold uppercase tracking-wide text-zinc-800 hover:bg-zinc-50 transition-colors"
        >
          <Receipt className="h-4 w-4" /> Charge a Driver
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300">
        <DialogHeader>
          <DialogTitle className="font-display">Charge a Driver</DialogTitle>
          <DialogDescription>
            For equipment they bought (jump box, jack, uniforms…) or damages they owe. Charges are
            deducted on the Friday payday report.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-0 border border-zinc-300">
            <button
              type="button"
              data-testid="charge-type-equipment"
              onClick={() => setType("equipment")}
              className={`py-2 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1 transition-colors ${
                type === "equipment" ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" /> Equipment
            </button>
            <button
              type="button"
              data-testid="charge-type-damage"
              onClick={() => setType("damage")}
              className={`py-2 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1 transition-colors ${
                type === "damage" ? "bg-red-500 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" /> Damage
            </button>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">Driver</label>
            <input
              data-testid="charge-driver-input"
              list="charge-driver-list"
              className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={driver}
              onChange={(e) => setDriver(e.target.value)}
              placeholder="Driver name"
            />
            <datalist id="charge-driver-list">
              {driverSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>

          {type === "equipment" && (
            <Select value={item} onValueChange={pickItem}>
              <SelectTrigger data-testid="charge-equipment-select" className="rounded-none border-zinc-300 h-10 text-sm">
                <SelectValue placeholder="Equipment item (optional)" />
              </SelectTrigger>
              <SelectContent>
                {equipment.map((eq) => (
                  <SelectItem key={eq.id || eq.name} value={eq.name}>
                    {eq.name}
                    {eq.price > 0 ? ` · $${eq.price}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <input
            data-testid="charge-description-input"
            className="w-full bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={type === "damage" ? "What was damaged" : "Item / note"}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">Amount</label>
              <input
                data-testid="charge-amount-input"
                type="number"
                step="0.01"
                className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">Date</label>
              <input
                data-testid="charge-date-input"
                type="date"
                className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <button
            data-testid="charge-submit-btn"
            type="submit"
            disabled={saving}
            className="w-full bg-zinc-900 text-white px-4 py-3 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Add Charge
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
