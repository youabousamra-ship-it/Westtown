import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Settings, Plus, Trash2 } from "lucide-react";

export default function ProvidersDialog({ providers, onAdd, onDelete }) {
  const [name, setName] = useState("");

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAdd(name.trim());
    setName("");
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          data-testid="open-providers-btn"
          className="inline-flex items-center gap-1.5 border border-zinc-300 bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-zinc-700 hover:bg-zinc-50 transition-colors"
        >
          <Settings className="h-3.5 w-3.5" /> Sources
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300">
        <DialogHeader>
          <DialogTitle className="font-display">Manage Call Sources</DialogTitle>
          <DialogDescription>
            These are where your calls come from (AAA, Towbook, insurance, etc.). Add or remove
            sources used in the cash sheet.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex gap-2">
          <input
            data-testid="provider-name-input"
            className="flex-1 bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
            placeholder="Add a source (e.g. GEICO)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            data-testid="add-provider-btn"
            type="submit"
            className="bg-zinc-900 text-white px-4 flex items-center gap-1 text-sm font-semibold hover:bg-zinc-800 transition-colors"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>
        <div className="max-h-72 overflow-y-auto border border-zinc-200 divide-y divide-zinc-100">
          {providers.map((p) => (
            <div
              key={p.id || p.name}
              className="flex items-center justify-between px-3 py-2 hover:bg-zinc-50"
            >
              <span className="text-sm text-zinc-800">{p.name}</span>
              <button
                data-testid={`delete-provider-${p.id}`}
                onClick={() => onDelete(p.id)}
                className="text-zinc-300 hover:text-red-500 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
