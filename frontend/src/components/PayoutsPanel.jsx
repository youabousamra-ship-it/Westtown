import { money } from "@/lib/apiClient";
import { HandCoins, Trash2, UserCog, Package, MoreHorizontal } from "lucide-react";

const ICON = { loan: UserCog, supplies: Package, other: MoreHorizontal };

export default function PayoutsPanel({ payouts, onDelete }) {
  if (!payouts || payouts.length === 0) return null;
  const total = payouts.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  return (
    <div className="bg-white border border-zinc-200 shadow-sm" data-testid="payouts-panel">
      <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between">
        <h3 className="font-display font-bold text-sm uppercase tracking-wide text-zinc-900 flex items-center gap-1.5">
          <HandCoins className="h-4 w-4 text-zinc-500" /> Cash Paid Out
        </h3>
        <span className="font-mono font-bold text-sm text-red-600">−{money(total)}</span>
      </div>
      <div className="divide-y divide-zinc-100">
        {payouts.map((p) => {
          const Ic = ICON[p.payout_type] || MoreHorizontal;
          return (
            <div key={p.id} className="px-4 py-2 flex items-center justify-between" data-testid={`payout-${p.id}`}>
              <div className="flex items-center gap-2 min-w-0">
                <Ic className="h-4 w-4 text-zinc-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm text-zinc-800 truncate">
                    {p.recipient || "—"}
                    <span className="text-[10px] uppercase font-bold text-zinc-400 ml-1.5">{p.payout_type}</span>
                  </div>
                  {p.description && <div className="text-[11px] text-zinc-400 truncate">{p.description}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono font-semibold text-sm text-red-600">−{money(p.amount)}</span>
                <button
                  data-testid={`delete-payout-${p.id}`}
                  onClick={() => onDelete(p.id)}
                  className="text-zinc-300 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
