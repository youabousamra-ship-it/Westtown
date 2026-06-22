import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { money } from "@/lib/apiClient";
import { Banknote, CreditCard, ScrollText, XCircle, AlarmClock } from "lucide-react";

export default function ReminderModal({ open, onOpenChange, openEntries, onMark }) {
  const mark = (id, updates) => onMark(id, updates);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-none sm:rounded-none border-2 border-red-500 max-w-lg" data-testid="reminder-modal">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2 text-red-600">
            <AlarmClock className="h-5 w-5" /> Close out these calls
          </DialogTitle>
          <DialogDescription>
            How was each one paid? Mark it now so drivers get paid right on Friday.
          </DialogDescription>
        </DialogHeader>

        {openEntries.length === 0 ? (
          <div className="py-8 text-center">
            <p className="font-display font-bold text-green-600 text-lg">All caught up! 🎉</p>
            <p className="text-sm text-zinc-500 mt-1">Every call is marked.</p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200">
            {openEntries.map((e) => (
              <div key={e.id} className="p-3" data-testid={`reminder-item-${e.id}`}>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <span className="font-semibold text-sm text-zinc-900">{e.driver_name}</span>
                    {e.service && <span className="text-xs text-zinc-500 ml-2">{e.service}</span>}
                    {e.ticket && <span className="text-[11px] text-zinc-400 ml-2 font-mono">#{e.ticket}</span>}
                  </div>
                  <span className="font-mono font-bold text-zinc-900">{money(e.amount)}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    data-testid={`reminder-cash-${e.id}`}
                    onClick={() => mark(e.id, { payment_method: "cash" })}
                    className="flex items-center justify-center gap-1 py-2 text-xs font-bold border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
                  >
                    <Banknote className="h-3.5 w-3.5" /> Cash
                  </button>
                  <button
                    data-testid={`reminder-card-${e.id}`}
                    onClick={() => mark(e.id, { payment_method: "card" })}
                    className="flex items-center justify-center gap-1 py-2 text-xs font-bold border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Card
                  </button>
                  <button
                    data-testid={`reminder-check-${e.id}`}
                    onClick={() => mark(e.id, { payment_method: "check" })}
                    className="flex items-center justify-center gap-1 py-2 text-xs font-bold border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors"
                  >
                    <ScrollText className="h-3.5 w-3.5" /> Check
                  </button>
                  <button
                    data-testid={`reminder-cancel-${e.id}`}
                    onClick={() => mark(e.id, { status: "canceled" })}
                    className="flex items-center justify-center gap-1 py-2 text-xs font-bold border border-zinc-300 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 transition-colors"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
