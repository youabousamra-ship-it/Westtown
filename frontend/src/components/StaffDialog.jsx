import { useCallback, useEffect, useState } from "react";
import { api, formatApiErrorDetail } from "@/lib/apiClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Users, Plus, Trash2, ShieldCheck, User, Check } from "lucide-react";
import { toast } from "sonner";
import { logError } from "@/lib/logger";

export default function StaffDialog({ currentUserId }) {
  const [open, setOpen] = useState(false);
  const [staff, setStaff] = useState([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState("dispatcher");

  const load = useCallback(
    () =>
      api
        .get("/staff")
        .then((r) => setStaff(r.data))
        .catch((e) => logError("Failed to load staff:", e)),
    []
  );

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const onPhone = (val) => {
    setPhone(val);
    const digits = val.replace(/\D/g, "");
    setPin(digits.length >= 4 ? digits.slice(-4) : ""); // PIN = last 4 of cell
  };

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim() || pin.length !== 4) return;
    try {
      await api.post("/staff", { name: name.trim(), phone: phone.trim(), pin, role });
      toast.success(`${name.trim()} added`);
      setName("");
      setPhone("");
      setPin("");
      setRole("dispatcher");
      load();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/staff/${id}`);
      load();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
  };

  const approve = async (id) => {
    try {
      await api.patch(`/staff/${id}`, { status: "active" });
      toast.success("Approved");
      load();
    } catch (err) {
      toast.error(formatApiErrorDetail(err.response?.data?.detail) || "Failed");
    }
  };

  const pending = staff.filter((s) => s.status === "pending");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          data-testid="open-staff-btn"
          className="inline-flex items-center gap-1.5 border border-zinc-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-zinc-800 transition-colors"
        >
          <Users className="h-3.5 w-3.5" /> Staff
        </button>
      </DialogTrigger>
      <DialogContent className="rounded-none sm:rounded-none border-zinc-300">
        <DialogHeader>
          <DialogTitle className="font-display">Manage Staff & PINs</DialogTitle>
          <DialogDescription>
            Add dispatchers and owners with their name and 4-digit PIN (last 4 of their cell).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={add} className="space-y-2 bg-zinc-50 border border-zinc-200 p-3">
          <div className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
            Add employee
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              data-testid="staff-name-input"
              className="bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              data-testid="staff-phone-input"
              type="tel"
              className="bg-white border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="Cell phone"
              value={phone}
              onChange={(e) => onPhone(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-4">
              <input
                data-testid="staff-pin-input"
                className="w-full bg-white border border-zinc-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                placeholder="PIN"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
            </div>
            <select
              data-testid="staff-role-select"
              className="col-span-4 bg-white border border-zinc-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="dispatcher">Dispatcher</option>
              <option value="owner">Owner</option>
            </select>
            <button
              data-testid="add-staff-btn"
              type="submit"
              className="col-span-4 bg-zinc-900 text-white flex items-center justify-center gap-1 text-sm font-bold uppercase tracking-wide hover:bg-zinc-800 transition-colors"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            PIN auto-fills from the last 4 digits of the cell phone. Change it if you like.
          </p>
        </form>

        {pending.length > 0 && (
          <div className="border border-amber-300 bg-amber-50 p-3" data-testid="pending-approvals">
            <div className="text-xs font-bold uppercase tracking-wide text-amber-700 mb-2">
              {pending.length} pending approval{pending.length > 1 ? "s" : ""}
            </div>
            <div className="space-y-1.5">
              {pending.map((s) => (
                <div key={s.id} className="flex items-center justify-between bg-white border border-amber-200 px-3 py-2">
                  <span className="text-sm font-medium text-zinc-800">{s.name}</span>
                  <div className="flex items-center gap-2">
                    <button
                      data-testid={`approve-staff-${s.id}`}
                      onClick={() => approve(s.id)}
                      className="inline-flex items-center gap-1 bg-green-600 text-white px-2.5 py-1 text-xs font-bold uppercase tracking-wide hover:bg-green-700 transition-colors"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      data-testid={`reject-staff-${s.id}`}
                      onClick={() => remove(s.id)}
                      className="text-zinc-400 hover:text-red-500 transition-colors"
                      title="Reject"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-72 overflow-y-auto border border-zinc-200 divide-y divide-zinc-100">
          {staff.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-3 py-2 hover:bg-zinc-50">
              <div className="flex items-center gap-2">
                {s.role === "owner" ? (
                  <ShieldCheck className="h-4 w-4 text-amber-500" />
                ) : (
                  <User className="h-4 w-4 text-zinc-400" />
                )}
                <span className="text-sm text-zinc-800">{s.name}</span>
                {s.phone && (
                  <span className="text-[11px] text-zinc-400 font-mono">{s.phone}</span>
                )}
                <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">
                  {s.role}
                </span>
                {s.status === "pending" && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600 bg-amber-100 px-1.5 py-0.5">
                    pending
                  </span>
                )}
              </div>
              {s.id !== currentUserId && (
                <button
                  data-testid={`delete-staff-${s.id}`}
                  onClick={() => remove(s.id)}
                  className="text-zinc-300 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-zinc-400">
          PINs are the last 4 digits of each person's cell phone. They're stored encrypted.
        </p>
      </DialogContent>
    </Dialog>
  );
}
