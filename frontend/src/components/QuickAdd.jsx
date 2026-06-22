import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Phone, DollarSign, User, BatteryCharging, PlusCircle, Loader2, Hash } from "lucide-react";

export default function QuickAdd({ providers, services = [], onAdd, defaultProvider }) {
  const [driver, setDriver] = useState("");
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [ticket, setTicket] = useState("");
  const [service, setService] = useState("");
  const [provider, setProvider] = useState(defaultProvider || "Regular cash call");
  const [isBattery, setIsBattery] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickService = (name) => {
    setService(name);
    const s = services.find((x) => x.name === name);
    if (s && (!amount || parseFloat(amount) === 0)) setAmount(String(s.price));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!driver.trim()) return;
    setSaving(true);
    await onAdd({
      driver_name: driver,
      amount: parseFloat(amount) || 0,
      customer_phone: phone,
      ticket: isBattery ? "" : ticket,
      service: isBattery ? "" : service,
      provider: isBattery ? "" : provider,
      entry_type: isBattery ? "battery" : "cash_call",
    });
    setSaving(false);
    setDriver("");
    setAmount("");
    setPhone("");
    setTicket("");
    setService("");
  };

  return (
    <div className="bg-white border border-zinc-200 shadow-sm">
      <div className="bg-zinc-900 text-white px-4 py-3 flex items-center gap-2">
        <PlusCircle className="h-4 w-4 text-amber-400" />
        <h3 className="font-display font-bold text-sm uppercase tracking-wide">
          Log a Call
        </h3>
      </div>
      <form onSubmit={submit} className="p-4 space-y-3" data-testid="quick-add-form">
        {/* Type toggle */}
        <div className="grid grid-cols-2 gap-0 border border-zinc-300">
          <button
            type="button"
            data-testid="type-cashcall-btn"
            onClick={() => setIsBattery(false)}
            className={`py-2 text-xs font-bold uppercase tracking-wide transition-colors ${
              !isBattery ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            Cash Call
          </button>
          <button
            type="button"
            data-testid="type-battery-btn"
            onClick={() => setIsBattery(true)}
            className={`py-2 text-xs font-bold uppercase tracking-wide transition-colors flex items-center justify-center gap-1 ${
              isBattery ? "bg-amber-400 text-zinc-900" : "bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            <BatteryCharging className="h-3.5 w-3.5" /> Battery
          </button>
        </div>

        <div className="relative">
          <User className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            data-testid="quick-add-driver"
            className="w-full bg-white border border-zinc-300 pl-8 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            placeholder="Driver name"
            value={driver}
            onChange={(e) => setDriver(e.target.value)}
            autoFocus
          />
        </div>

        {!isBattery && (
          <Select value={service} onValueChange={pickService}>
            <SelectTrigger
              data-testid="quick-add-service"
              className="rounded-none border-zinc-300 h-11 text-sm"
            >
              <SelectValue placeholder="Service (sets starting price)" />
            </SelectTrigger>
            <SelectContent>
              {services.map((s) => (
                <SelectItem key={s.id || s.name} value={s.name}>
                  {s.name} · ${s.price}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="relative">
          <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            data-testid="quick-add-amount"
            type="number"
            step="0.01"
            className="w-full bg-white border border-zinc-300 pl-8 pr-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
            placeholder={isBattery ? "Battery amount" : "Cash amount"}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {!isBattery && (
          <>
            <div className="relative">
              <Phone className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                data-testid="quick-add-phone"
                className="w-full bg-white border border-zinc-300 pl-8 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                placeholder="Customer phone (optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div className="relative">
              <Hash className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                data-testid="quick-add-ticket"
                className="w-full bg-white border border-zinc-300 pl-8 pr-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                placeholder="Ticket / Call # (optional)"
                value={ticket}
                onChange={(e) => setTicket(e.target.value)}
              />
            </div>

            <Select value={provider} onValueChange={setProvider}>
              <SelectTrigger
                data-testid="quick-add-provider"
                className="rounded-none border-zinc-300 h-11 text-sm"
              >
                <SelectValue placeholder="Provider / Source" />
              </SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id || p.name} value={p.name}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}

        <button
          data-testid="quick-add-submit"
          type="submit"
          disabled={saving}
          className="w-full bg-amber-400 text-zinc-900 px-4 py-3 text-sm font-bold uppercase tracking-wide hover:bg-amber-300 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
          Add to Sheet
        </button>
      </form>
    </div>
  );
}
