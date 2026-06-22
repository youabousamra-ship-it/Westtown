import { money } from "@/lib/apiClient";
import { Banknote, CreditCard, ScrollText, BatteryCharging, TrendingUp } from "lucide-react";

function Stat({ label, value, accent }) {
  return (
    <div className="border border-zinc-200 bg-white p-3">
      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-zinc-500">
        {label}
      </div>
      <div className={`font-mono font-bold text-lg ${accent || "text-zinc-900"}`}>{value}</div>
    </div>
  );
}

export default function SummaryPanel({ summary }) {
  if (!summary) return null;
  const t = summary.totals;

  return (
    <div className="space-y-4">
      {/* Totals */}
      <div className="bg-white border border-zinc-200 shadow-sm">
        <div className="bg-zinc-900 text-white px-4 py-3 flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          <h3 className="font-display font-bold text-sm uppercase tracking-wide">Shift Totals</h3>
        </div>
        <div className="p-3 grid grid-cols-2 gap-2">
          <Stat label="Total Sales" value={money(t.total_sales)} />
          <Stat label="Cash Calls" value={money(t.cash_call_total)} />
          <Stat
            label="Driver Owes"
            value={money(t.owed_total)}
            accent={t.owed_total > 0 ? "text-orange-600" : "text-zinc-900"}
          />
          <Stat label="Turned In" value={money(t.turned_in_total)} accent="text-green-600" />
        </div>
        <div className="px-3 pb-3 grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center border border-green-200 bg-green-50 py-2">
            <Banknote className="h-4 w-4 text-green-600" />
            <span className="font-mono font-bold text-sm text-green-700 mt-1">
              {money(t.cash_total)}
            </span>
            <span className="text-[10px] uppercase text-green-600 font-bold">Cash</span>
          </div>
          <div className="flex flex-col items-center border border-blue-200 bg-blue-50 py-2">
            <CreditCard className="h-4 w-4 text-blue-600" />
            <span className="font-mono font-bold text-sm text-blue-700 mt-1">
              {money(t.card_total)}
            </span>
            <span className="text-[10px] uppercase text-blue-600 font-bold">Card</span>
          </div>
          <div className="flex flex-col items-center border border-purple-200 bg-purple-50 py-2">
            <ScrollText className="h-4 w-4 text-purple-600" />
            <span className="font-mono font-bold text-sm text-purple-700 mt-1">
              {money(t.check_total)}
            </span>
            <span className="text-[10px] uppercase text-purple-600 font-bold">Check</span>
          </div>
        </div>
        {t.card_fee_total > 0 && (
          <div className="px-3 pb-3">
            <div className="flex items-center justify-between border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
              <span className="font-bold uppercase text-blue-700">Card +4% fee</span>
              <span className="font-mono font-bold text-blue-700">
                {money(t.card_fee_total)} → {money(t.card_charged_total)} charged
              </span>
            </div>
          </div>
        )}
        <div className="px-3 pb-3">
          <div className="flex items-center justify-between border border-amber-200 bg-amber-50 px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-700">
              <BatteryCharging className="h-4 w-4" /> Battery Sales
            </span>
            <span className="font-mono font-bold text-amber-700">{money(t.battery_total)}</span>
          </div>
        </div>
      </div>

      {/* Driver balances */}
      <div className="bg-white border border-zinc-200 shadow-sm">
        <div className="px-4 py-3 border-b border-zinc-200">
          <h3 className="font-display font-bold text-sm uppercase tracking-wide text-zinc-900">
            Driver Balances
          </h3>
        </div>
        <div className="divide-y divide-zinc-100" data-testid="driver-balances">
          {summary.drivers.length === 0 && (
            <div className="p-4 text-sm text-zinc-400">No drivers yet.</div>
          )}
          {summary.drivers.map((d) => (
            <div key={d.driver_name} className="px-4 py-2.5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm text-zinc-900">{d.driver_name}</div>
                <div className="text-[11px] text-zinc-400 font-mono">
                  Sales {money(d.sales)}
                </div>
              </div>
              {d.owes > 0 ? (
                <span className="font-mono font-bold text-sm text-orange-600">
                  owes {money(d.owes)}
                </span>
              ) : (
                <span className="font-mono text-sm text-green-600">settled</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* By provider */}
      {summary.providers.length > 0 && (
        <div className="bg-white border border-zinc-200 shadow-sm">
          <div className="px-4 py-3 border-b border-zinc-200">
            <h3 className="font-display font-bold text-sm uppercase tracking-wide text-zinc-900">
              Sales by Source
            </h3>
          </div>
          <div className="divide-y divide-zinc-100">
            {summary.providers.map((p) => (
              <div key={p.provider} className="px-4 py-2 flex items-center justify-between">
                <span className="text-sm text-zinc-700">{p.provider}</span>
                <span className="font-mono font-semibold text-sm text-zinc-900">
                  {money(p.total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
