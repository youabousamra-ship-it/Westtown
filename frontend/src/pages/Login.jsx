import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Truck, Lock, Loader2, Delete, MapPin, Phone } from "lucide-react";

const BG =
  "https://images.unsplash.com/photo-1707905862671-5227ea6099ef?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzh8MHwxfHNlYXJjaHwyfHx0b3clMjB0cnVjayUyMG9uJTIwcm9hZHxlbnwwfHx8fDE3ODIxMDg3NjR8MA&ixlib=rb-4.1.0&q=85";

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [mode, setMode] = useState("pin"); // pin | register | pending
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const press = (d) => {
    setError("");
    if (pin.length < 4) setPin(pin + d);
  };
  const back = () => setPin(pin.slice(0, -1));

  const submitPin = async () => {
    if (pin.length !== 4) return;
    setLoading(true);
    const res = await login(pin);
    setLoading(false);
    if (res.ok) navigate("/");
    else if (res.notFound) setMode("register");
    else setError(res.error);
  };

  const submitRegister = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    const res = await register(name.trim(), pin);
    setLoading(false);
    if (res.pending) setMode("pending");
    else if (res.ok) navigate("/");
    else setError(res.error);
  };

  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: brand panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 bg-zinc-900 text-white overflow-hidden">
        <img src={BG} alt="Tow truck" className="absolute inset-0 w-full h-full object-cover opacity-25" />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 bg-amber-400 text-zinc-900 flex items-center justify-center">
            <Truck className="h-6 w-6" strokeWidth={2.5} />
          </div>
          <div>
            <div className="font-display font-black text-xl tracking-tight leading-none">
              WESTTOWN TOWING
            </div>
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-amber-400">
              Cash Sheet
            </div>
          </div>
        </div>
        <div className="relative z-10">
          <h1 className="font-display font-black text-4xl xl:text-5xl leading-[1.05] tracking-tight">
            Every cash call.
            <br />
            Marked. Tracked.
            <br />
            <span className="text-amber-400">No payday fights.</span>
          </h1>
          <p className="mt-5 text-zinc-300 text-base max-w-md leading-relaxed">
            Punch in your 4-digit PIN. Log calls the second the phone rings, mark
            cash, card, check or canceled in one tap, and always know who owes what.
          </p>
        </div>
        <div className="relative z-10 space-y-1 text-sm text-zinc-300 font-mono">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-amber-400" /> 3830 Corunna Rd, Flint, MI 48532
          </div>
          <div className="flex items-center gap-2">
            <Phone className="h-3.5 w-3.5 text-amber-400" /> 810-237-1100
          </div>
        </div>
      </div>

      {/* Right: PIN entry */}
      <div className="flex items-center justify-center p-6 bg-zinc-50">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="h-10 w-10 bg-amber-400 text-zinc-900 flex items-center justify-center">
              <Truck className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div className="font-display font-black text-lg tracking-tight">WESTTOWN TOWING</div>
          </div>

          {mode === "pin" ? (
            <>
              <div className="flex items-center gap-2 mb-1">
                <Lock className="h-4 w-4 text-zinc-400" />
                <span className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                  Dispatcher Access
                </span>
              </div>
              <h2 className="font-display font-bold text-2xl tracking-tight text-zinc-900 mb-6">
                Enter your PIN
              </h2>

              {/* PIN dots */}
              <div className="flex justify-center gap-3 mb-6" data-testid="pin-display">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={`h-4 w-4 rounded-full border-2 transition-colors ${
                      pin.length > i ? "bg-zinc-900 border-zinc-900" : "border-zinc-300"
                    }`}
                  />
                ))}
              </div>

              {error && (
                <div data-testid="login-error" className="bg-red-50 border border-red-300 text-red-700 text-sm px-3 py-2 mb-4 text-center">
                  {error}
                </div>
              )}

              {/* Keypad */}
              <div className="grid grid-cols-3 gap-3">
                {KEYS.map((k) => (
                  <button
                    key={k}
                    data-testid={`pin-key-${k}`}
                    onClick={() => press(k)}
                    className="h-16 bg-white border border-zinc-300 font-mono font-bold text-2xl text-zinc-900 hover:bg-zinc-900 hover:text-white transition-colors active:scale-95"
                  >
                    {k}
                  </button>
                ))}
                <button
                  data-testid="pin-key-back"
                  onClick={back}
                  className="h-16 bg-white border border-zinc-300 text-zinc-500 flex items-center justify-center hover:bg-zinc-100 transition-colors"
                >
                  <Delete className="h-6 w-6" />
                </button>
                <button
                  data-testid="pin-key-0"
                  onClick={() => press("0")}
                  className="h-16 bg-white border border-zinc-300 font-mono font-bold text-2xl text-zinc-900 hover:bg-zinc-900 hover:text-white transition-colors active:scale-95"
                >
                  0
                </button>
                <button
                  data-testid="pin-submit"
                  onClick={submitPin}
                  disabled={pin.length !== 4 || loading}
                  className="h-16 bg-amber-400 text-zinc-900 font-bold uppercase tracking-wide flex items-center justify-center hover:bg-amber-300 transition-colors disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : "Go"}
                </button>
              </div>

              <p className="mt-6 text-center text-xs text-zinc-400">
                New here? Punch in a fresh 4-digit PIN and tap Go to set up your name.
              </p>
            </>
          ) : mode === "register" ? (
            <>
              <div className="flex items-center gap-2 mb-1">
                <Lock className="h-4 w-4 text-zinc-400" />
                <span className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                  New Dispatcher
                </span>
              </div>
              <h2 className="font-display font-bold text-2xl tracking-tight text-zinc-900 mb-2">
                Set up your account
              </h2>
              <p className="text-sm text-zinc-500 mb-6">
                PIN <span className="font-mono font-bold text-zinc-900">{pin}</span> isn't set up
                yet. Add your name to claim it.
              </p>

              <form onSubmit={submitRegister} className="space-y-4">
                <div>
                  <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                    Your Name
                  </label>
                  <input
                    data-testid="register-name-input"
                    className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                    placeholder="e.g. Jane"
                  />
                </div>

                {error && (
                  <div data-testid="register-error" className="bg-red-50 border border-red-300 text-red-700 text-sm px-3 py-2">
                    {error}
                  </div>
                )}

                <button
                  data-testid="register-submit"
                  type="submit"
                  disabled={loading}
                  className="w-full bg-zinc-900 text-white px-4 py-3 text-sm font-semibold uppercase tracking-wide hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create & Sign In
                </button>
              </form>

              <button
                data-testid="back-to-pin"
                onClick={() => {
                  setMode("pin");
                  setPin("");
                  setError("");
                }}
                className="mt-5 text-sm text-zinc-600 hover:text-zinc-900 transition-colors"
              >
                ← Back to PIN
              </button>
            </>
          ) : (
            <div data-testid="pending-screen" className="text-center py-6">
              <div className="mx-auto h-14 w-14 bg-amber-100 border border-amber-300 flex items-center justify-center mb-4">
                <Lock className="h-7 w-7 text-amber-600" />
              </div>
              <h2 className="font-display font-bold text-2xl tracking-tight text-zinc-900 mb-2">
                Waiting for approval
              </h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Your account (PIN <span className="font-mono font-bold text-zinc-900">{pin}</span>)
                was created. An <span className="font-semibold">owner must approve you</span> before
                you can sign in. Ask an owner to open <span className="font-semibold">Staff</span>{" "}
                and approve your PIN.
              </p>
              <button
                data-testid="pending-back-to-pin"
                onClick={() => {
                  setMode("pin");
                  setPin("");
                  setName("");
                  setError("");
                }}
                className="mt-6 text-sm text-zinc-600 hover:text-zinc-900 transition-colors"
              >
                ← Back to PIN
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
