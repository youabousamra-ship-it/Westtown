import { useState, useEffect } from "react";
import { money } from "@/lib/apiClient";
import {
  Banknote,
  CreditCard,
  ScrollText,
  XCircle,
  Trash2,
  BatteryCharging,
  Check,
  Clock,
  Undo2,
  Pencil,
} from "lucide-react";

const PM_BADGE = {
  cash: "bg-green-100 text-green-700 border-green-300",
  card: "bg-blue-100 text-blue-700 border-blue-300",
  check: "bg-purple-100 text-purple-700 border-purple-300",
};
const PM_LABEL = { cash: "CASH", card: "CARD", check: "CHECK" };

function StatusCell({ e, onMark }) {
  if (e.status === "canceled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-zinc-200 text-zinc-500 border border-zinc-300 line-through">
        CANCELED
      </span>
    );
  }
  if (e.status === "open") {
    return (
      <div className="flex flex-wrap items-center gap-1">
        <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-red-100 text-red-700 border border-red-300 animate-pulse mr-1">
          <Clock className="h-3 w-3" /> UNMARKED
        </span>
        <button
          data-testid={`mark-cash-${e.id}`}
          onClick={() => onMark(e.id, { payment_method: "cash" })}
          title="Paid cash"
          className="p-1.5 border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
        >
          <Banknote className="h-4 w-4" />
        </button>
        <button
          data-testid={`mark-card-${e.id}`}
          onClick={() => onMark(e.id, { payment_method: "card" })}
          title="Paid credit card"
          className="p-1.5 border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
        >
          <CreditCard className="h-4 w-4" />
        </button>
        <button
          data-testid={`mark-check-${e.id}`}
          onClick={() => onMark(e.id, { payment_method: "check" })}
          title="Paid check"
          className="p-1.5 border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors"
        >
          <ScrollText className="h-4 w-4" />
        </button>
        <button
          data-testid={`mark-canceled-${e.id}`}
          onClick={() => onMark(e.id, { status: "canceled" })}
          title="Call canceled"
          className="p-1.5 border border-zinc-300 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 transition-colors"
        >
          <XCircle className="h-4 w-4" />
        </button>
      </div>
    );
  }
  // paid
  return (
    <div className="flex items-center gap-2">
      <span
        className={`inline-flex items-center px-2 py-1 text-xs font-bold border ${PM_BADGE[e.payment_method]}`}
      >
        {PM_LABEL[e.payment_method]}
      </span>
      <button
        data-testid={`reopen-${e.id}`}
        onClick={() => onMark(e.id, { status: "open" })}
        title="Undo / re-mark"
        className="p-1 text-zinc-400 hover:text-zinc-700 transition-colors"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function OwesCell({ e, onMark }) {
  if (e.status !== "paid" || e.payment_method !== "cash")
    return <span className="text-zinc-300">—</span>;
  if (e.turned_in) {
    return (
      <button
        data-testid={`unturn-${e.id}`}
        onClick={() => onMark(e.id, { turned_in: false })}
        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-green-100 text-green-700 border border-green-300"
        title="Mark as still owed"
      >
        <Check className="h-3 w-3" /> TURNED IN
      </button>
    );
  }
  return (
    <button
      data-testid={`turnin-${e.id}`}
      onClick={() => onMark(e.id, { turned_in: true })}
      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-orange-100 text-orange-700 border border-orange-300 hover:bg-orange-200 transition-colors"
      title="Driver turned in this cash"
    >
      OWES {money(e.amount)} → Turn in
    </button>
  );
}

function AmountCell({ e, onMark }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(e.amount));
  useEffect(() => setVal(String(e.amount)), [e.amount]);

  const save = () => {
    setEditing(false);
    const n = parseFloat(val);
    if (!isNaN(n) && n !== e.amount) onMark(e.id, { amount: n });
    else setVal(String(e.amount));
  };

  if (editing) {
    return (
      <input
        data-testid={`amount-input-${e.id}`}
        autoFocus
        type="number"
        step="0.01"
        value={val}
        onChange={(ev) => setVal(ev.target.value)}
        onBlur={save}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") save();
          if (ev.key === "Escape") {
            setEditing(false);
            setVal(String(e.amount));
          }
        }}
        className="w-24 text-right border-2 border-zinc-900 px-2 py-1 text-sm font-mono focus:outline-none"
      />
    );
  }
  return (
    <button
      data-testid={`amount-edit-${e.id}`}
      onClick={() => setEditing(true)}
      title="Tap to change the amount"
      className="group inline-flex items-center gap-1.5 font-mono font-semibold text-zinc-900 hover:text-amber-600 transition-colors"
    >
      {money(e.amount)}
      <Pencil className="h-3 w-3 text-zinc-300 group-hover:text-amber-600" />
    </button>
  );
}

export default function EntriesTable({ entries, onMark, onDelete }) {
  if (entries.length === 0) {
    return (
      <div className="bg-white border border-zinc-200 p-12 text-center">
        <p className="font-display font-semibold text-zinc-400">No calls logged yet</p>
        <p className="text-sm text-zinc-400 mt-1">Use “Log a Call” when the phone rings.</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-zinc-200 shadow-sm overflow-x-auto">
      <table className="w-full text-left border-collapse" data-testid="entries-table">
        <thead>
          <tr className="bg-zinc-100 border-b border-zinc-300 text-xs font-bold uppercase tracking-wider text-zinc-600">
            <th className="p-3 w-[28%]">Owes / Turned In</th>
            <th className="p-3">Driver</th>
            <th className="p-3">Source</th>
            <th className="p-3 text-right">Amount</th>
            <th className="p-3 w-[30%]">Payment</th>
            <th className="p-3 w-8"></th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr
              key={e.id}
              data-testid={`entry-row-${e.id}`}
              className={`border-b border-zinc-100 hover:bg-zinc-50 transition-colors ${
                e.status === "open" ? "bg-red-50/40" : ""
              }`}
            >
              <td className="p-3">
                <OwesCell e={e} onMark={onMark} />
              </td>
              <td className="p-3">
                <div className="font-semibold text-zinc-900 text-sm flex items-center gap-1.5">
                  {e.entry_type === "battery" && (
                    <BatteryCharging className="h-4 w-4 text-amber-500" />
                  )}
                  {e.driver_name}
                </div>
                {e.customer_phone && (
                  <div className="text-xs text-zinc-400 font-mono">{e.customer_phone}</div>
                )}
                {e.ticket && (
                  <div className="text-[11px] text-zinc-500 font-mono">#{e.ticket}</div>
                )}
              </td>
              <td className="p-3">
                {e.entry_type === "battery" ? (
                  <span className="text-xs font-bold uppercase tracking-wide text-amber-600">
                    Battery Sale
                  </span>
                ) : (
                  <div>
                    {e.service && (
                      <div className="text-sm font-medium text-zinc-800">{e.service}</div>
                    )}
                    <div className="text-xs text-zinc-500">{e.provider || "—"}</div>
                  </div>
                )}
              </td>
              <td className="p-3 text-right">
                <AmountCell e={e} onMark={onMark} />
                {e.status === "paid" && e.payment_method === "card" && (
                  <div className="text-[11px] text-blue-600 font-mono">
                    +4% {money(e.amount * 0.04)} = {money(e.amount * 1.04)}
                  </div>
                )}
              </td>
              <td className="p-3">
                <StatusCell e={e} onMark={onMark} />
              </td>
              <td className="p-3">
                <button
                  data-testid={`delete-${e.id}`}
                  onClick={() => onDelete(e.id)}
                  className="text-zinc-300 hover:text-red-500 transition-colors"
                  title="Delete entry"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
