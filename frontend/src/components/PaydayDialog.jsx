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
import { Calculator, Download, Loader2, CheckCircle2 } from "lucide-react";
import { todayStr } from "@/lib/shifts";
import { toast } from "sonner";

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PaydayDialog() {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(todayStr());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/payday", { params: { date_from: from, date_to: to } });
      setReport(data);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
    setLoading(false);
  };

  const onOpenChange = (v) => {
    setOpen(v);
    if (v && !report) run();
  };

  const settle = async (driver) => {
    try {
      await api.post("/charges/settle", null, { params: { driver, date_from: from, date_to: to } });
      toast.success(`${driver}'s charges marked settled`);
      run();
    } catch (err) {
      toast.error("Failed to settle");
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const headers = [
      "Driver", "Total Sales", "Cash Collected", "Card", "Check", "Cash Owed",
      "Turned In", "Battery Sales", "Equipment", "Damages", "Net Owed",
    ];
    const lines = [headers.join(",")];
    report.rows.forEach((r) => {
      lines.push(
        [r.driver_name, r.total_sales, r.cash_collected, r.card_total, r.check_total,
         r.owed, r.turned_in, r.battery_sales, r.equipment, r.damages, r.net_owed]
          .map((v) => (typeof v === "string" ? `"${v.replace(/"/g, '""')}"` : v))
          .join(",")
      );
    });
    const t = report.totals;
    lines.push(["TOTALS", t.total_sales, "", "", "", t.owed, t.turned_in, "", t.equipment, t.damages, t.net_owed].join(","));
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `westtown-payday-${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          data-testid="open-payday-btn"
          className="inline-flex items-center gap-1.5 bg-amber-400 text-zinc-900 px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-amber-300 transition-colors"
        >
          <Calculator className="h-3.5 w-3.5" /> Payday
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300 max-w-5xl">
        <DialogHeader>
          <DialogTitle className="font-display">Friday Payday Report</DialogTitle>
          <DialogDescription>
            What each driver owes the office: cash collected but not turned in, plus equipment and
            damage charges. Export to CSV for your records.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">From</label>
            <input
              data-testid="payday-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 block bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">To</label>
            <input
              data-testid="payday-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 block bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>
          <button
            data-testid="payday-run"
            onClick={run}
            className="bg-zinc-900 text-white px-4 py-2 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Run"}
          </button>
          <button
            data-testid="payday-export"
            onClick={exportCsv}
            disabled={!report || report.rows.length === 0}
            className="inline-flex items-center gap-1.5 border border-zinc-300 px-4 py-2 text-sm font-bold uppercase tracking-wide text-zinc-800 hover:bg-zinc-50 transition-colors disabled:opacity-40"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>

        <div className="overflow-x-auto border border-zinc-200 max-h-[55vh] overflow-y-auto">
          <table className="w-full text-left border-collapse" data-testid="payday-table">
            <thead className="sticky top-0">
              <tr className="bg-zinc-100 border-b border-zinc-300 text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                <th className="p-2">Driver</th>
                <th className="p-2 text-right">Owed (cash)</th>
                <th className="p-2 text-right">Turned In</th>
                <th className="p-2 text-right">Equipment</th>
                <th className="p-2 text-right">Damages</th>
                <th className="p-2 text-right">Net Owed</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {report?.rows?.length ? (
                report.rows.map((r) => (
                  <tr key={r.driver_name} className="border-b border-zinc-100 hover:bg-zinc-50" data-testid={`payday-row-${r.driver_name}`}>
                    <td className="p-2 font-semibold text-zinc-900">{r.driver_name}</td>
                    <td className="p-2 text-right font-mono text-orange-600">{money(r.owed)}</td>
                    <td className="p-2 text-right font-mono text-green-600">{money(r.turned_in)}</td>
                    <td className="p-2 text-right font-mono text-zinc-700">{money(r.equipment)}</td>
                    <td className="p-2 text-right font-mono text-red-600">{money(r.damages)}</td>
                    <td className="p-2 text-right font-mono font-bold text-zinc-900">{money(r.net_owed)}</td>
                    <td className="p-2 text-right">
                      {(r.equipment > 0 || r.damages > 0) && (
                        <button
                          data-testid={`payday-settle-${r.driver_name}`}
                          onClick={() => settle(r.driver_name)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-zinc-500 hover:text-green-600 transition-colors"
                          title="Mark this driver's charges as settled (charged on payday)"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Settle
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-zinc-400 text-sm">
                    {loading ? "Loading…" : "No activity in this range."}
                  </td>
                </tr>
              )}
            </tbody>
            {report?.rows?.length ? (
              <tfoot>
                <tr className="bg-zinc-900 text-white font-mono font-bold">
                  <td className="p-2 uppercase text-xs tracking-wide">Totals</td>
                  <td className="p-2 text-right">{money(report.totals.owed)}</td>
                  <td className="p-2 text-right">{money(report.totals.turned_in)}</td>
                  <td className="p-2 text-right">{money(report.totals.equipment)}</td>
                  <td className="p-2 text-right">{money(report.totals.damages)}</td>
                  <td className="p-2 text-right text-amber-400">{money(report.totals.net_owed)}</td>
                  <td className="p-2"></td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
