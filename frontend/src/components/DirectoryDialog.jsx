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
import {
  Contact,
  Phone,
  ChevronRight,
  ArrowLeft,
  ShieldCheck,
  User,
  Loader2,
  BatteryCharging,
} from "lucide-react";
import { toast } from "sonner";

const PM_LABEL = { cash: "CASH", card: "CARD", check: "CHECK" };
const PM_COLOR = {
  cash: "text-green-600",
  card: "text-blue-600",
  check: "text-purple-600",
};
const TYPE_LABEL = {
  equipment: "Equipment",
  damage: "Damage",
  adjustment: "Charge",
  payment: "Payment",
  loan: "Cash Loan",
};

function statusBadge(e) {
  if (e.status === "canceled") return <span className="text-zinc-400 line-through">canceled</span>;
  if (e.status === "open") return <span className="text-red-600 font-bold">UNMARKED</span>;
  return <span className={`font-bold ${PM_COLOR[e.payment_method]}`}>{PM_LABEL[e.payment_method]}</span>;
}

export default function DirectoryDialog() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadList = async () => {
    setLoading(true);
    try {
      const r = await api.get("/employees");
      setList(r.data);
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
    setLoading(false);
  };

  const onOpenChange = (v) => {
    setOpen(v);
    setProfile(null);
    if (v) loadList();
  };

  const openProfile = async (name) => {
    setLoadingProfile(true);
    setProfile({ name });
    try {
      const r = await api.get("/employees/profile", { params: { name } });
      setProfile(r.data);
    } catch (err) {
      toast.error("Failed to load profile");
      setProfile(null);
    }
    setLoadingProfile(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          data-testid="open-directory-btn"
          className="inline-flex items-center gap-1.5 border border-zinc-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-zinc-800 transition-colors"
        >
          <Contact className="h-3.5 w-3.5" /> Employees
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300 max-w-2xl">
        {!profile ? (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">Employee Directory</DialogTitle>
              <DialogDescription>
                Tap a name to see their phone, current bill balance and cash-call history.
              </DialogDescription>
            </DialogHeader>
            <div className="border border-zinc-200 max-h-[60vh] overflow-y-auto divide-y divide-zinc-100" data-testid="directory-list">
              {loading && <div className="p-6 text-center text-zinc-400"><Loader2 className="h-5 w-5 animate-spin inline" /></div>}
              {!loading && list.length === 0 && (
                <div className="p-6 text-center text-zinc-400 text-sm">No employees yet.</div>
              )}
              {list.map((e) => (
                <button
                  key={e.id}
                  data-testid={`directory-row-${e.name}`}
                  onClick={() => openProfile(e.name)}
                  className="w-full flex items-center justify-between px-4 py-3 hover:bg-zinc-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {e.role === "owner" ? (
                      <ShieldCheck className="h-4 w-4 text-amber-500 shrink-0" />
                    ) : (
                      <User className="h-4 w-4 text-zinc-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-zinc-900 truncate">
                        {e.name}
                        {e.status === "pending" && (
                          <span className="text-[10px] font-bold uppercase text-amber-600 ml-1.5">pending</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono">{e.phone || "no phone"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className={`font-mono text-sm font-bold ${e.balance > 0 ? "text-orange-600" : "text-zinc-400"}`}>
                        {e.balance > 0 ? `owes ${money(e.balance)}` : "—"}
                      </div>
                      <div className="text-[10px] text-zinc-400 uppercase">{e.calls} calls</div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-zinc-300" />
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <button
                data-testid="directory-back"
                onClick={() => setProfile(null)}
                className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-zinc-500 hover:text-zinc-900 transition-colors mb-1 w-fit"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> All employees
              </button>
              <DialogTitle className="font-display">{profile.name}</DialogTitle>
              <DialogDescription>
                {profile.role ? `${profile.role} · ` : ""}
                {profile.phone ? (
                  <a href={`tel:${profile.phone}`} className="text-zinc-700 hover:underline inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" /> {profile.phone}
                  </a>
                ) : (
                  "no phone on file"
                )}
              </DialogDescription>
            </DialogHeader>

            {loadingProfile ? (
              <div className="p-8 text-center text-zinc-400"><Loader2 className="h-5 w-5 animate-spin inline" /></div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <div className="border border-zinc-200 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Bill Balance</div>
                    <div className={`font-mono font-bold text-lg ${profile.balance > 0 ? "text-orange-600" : "text-green-600"}`} data-testid="profile-balance">
                      {money(profile.balance)}
                    </div>
                  </div>
                  <div className="border border-zinc-200 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Lifetime Sales</div>
                    <div className="font-mono font-bold text-lg text-zinc-900">{money(profile.stats?.total_sales || 0)}</div>
                  </div>
                  <div className="border border-zinc-200 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Cash Not Turned In</div>
                    <div className="font-mono font-bold text-lg text-orange-600">{money(profile.stats?.open_owed || 0)}</div>
                  </div>
                </div>

                {profile.ledger?.length > 0 && (
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-1">Bill Ledger</div>
                    <div className="border border-zinc-200 max-h-32 overflow-y-auto divide-y divide-zinc-100">
                      {profile.ledger.map((l, i) => (
                        <div key={l.id || `${l.date}-${l.charge_type}-${l.amount}-${i}`} className="flex items-center justify-between px-3 py-1.5 text-xs">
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
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-1">
                    Cash-Call History ({profile.entries?.length || 0})
                  </div>
                  <div className="border border-zinc-200 max-h-[35vh] overflow-y-auto" data-testid="profile-entries">
                    {profile.entries?.length === 0 ? (
                      <div className="p-4 text-center text-zinc-400 text-sm">No calls logged for this name.</div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-zinc-100 sticky top-0">
                          <tr className="text-[10px] uppercase tracking-wide text-zinc-500">
                            <th className="p-2">Date</th>
                            <th className="p-2">Service / Source</th>
                            <th className="p-2 text-right">Amount</th>
                            <th className="p-2 text-right">Paid</th>
                          </tr>
                        </thead>
                        <tbody>
                          {profile.entries.map((e) => (
                            <tr key={e.id} className="border-t border-zinc-100">
                              <td className="p-2 font-mono text-zinc-500">{e.date}</td>
                              <td className="p-2 text-zinc-700">
                                {e.entry_type === "battery" ? (
                                  <span className="inline-flex items-center gap-1 text-amber-600">
                                    <BatteryCharging className="h-3 w-3" /> Battery
                                  </span>
                                ) : (
                                  <>{e.service || e.provider || "—"}</>
                                )}
                              </td>
                              <td className="p-2 text-right font-mono">{money(e.amount)}</td>
                              <td className="p-2 text-right">{statusBadge(e)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
