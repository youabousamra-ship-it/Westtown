import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Wrench, Plus, Trash2 } from "lucide-react";
import { money } from "@/lib/apiClient";

export default function ServicesDialog({ services, onAdd, onDelete }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAdd(name.trim(), parseFloat(price) || 0);
    setName("");
    setPrice("");
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          data-testid="open-services-btn"
          className="inline-flex items-center gap-1.5 border border-zinc-300 bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-zinc-700 hover:bg-zinc-50 transition-colors"
        >
          <Wrench className="h-3.5 w-3.5" /> Services
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300">
        <DialogHeader>
          <DialogTitle className="font-display">Services & Starting Prices</DialogTitle>
          <DialogDescription>
            Picking a service auto-fills its starting price. Dispatch can still change the
            amount for distance, priority or accident calls.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex gap-2">
          <input
            data-testid="service-name-input"
            className="flex-1 bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            placeholder="Service name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            data-testid="service-price-input"
            type="number"
            step="0.01"
            className="w-28 bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
            placeholder="Price"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <button
            data-testid="add-service-btn"
            type="submit"
            className="bg-zinc-900 text-white px-4 flex items-center gap-1 text-sm font-semibold hover:bg-zinc-800 transition-colors"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
        <div className="max-h-72 overflow-y-auto border border-zinc-200 divide-y divide-zinc-100">
          {services.map((s) => (
            <div key={s.id || s.name} className="flex items-center justify-between px-3 py-2 hover:bg-zinc-50">
              <span className="text-sm text-zinc-800">{s.name}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm text-zinc-600">{money(s.price)}+</span>
                <button
                  data-testid={`delete-service-${s.id}`}
                  onClick={() => onDelete(s.id)}
                  className="text-zinc-300 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
