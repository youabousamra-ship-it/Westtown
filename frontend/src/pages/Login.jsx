import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Truck, Lock, Loader2 } from "lucide-react";

const BG =
  "https://images.unsplash.com/photo-1707905862671-5227ea6099ef?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzh8MHwxfHNlYXJjaHwyfHx0b3clMjB0cnVjayUyMG9uJTIwcm9hZHxlbnwwfHx8fDE3ODIxMDg3NjR8MA&ixlib=rb-4.1.0&q=85";

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res =
      mode === "login"
        ? await login(email, password)
        : await register(name, email, password);
    setLoading(false);
    if (res.ok) navigate("/");
    else setError(res.error);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: brand panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 bg-zinc-900 text-white overflow-hidden">
        <img
          src={BG}
          alt="Tow truck"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 bg-amber-400 text-zinc-900 flex items-center justify-center">
            <Truck className="h-6 w-6" strokeWidth={2.5} />
          </div>
          <div>
            <div className="font-display font-black text-xl tracking-tight leading-none">
              FLINT TOWING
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
            Log calls the second the phone rings. Mark cash, card, check or
            canceled in one tap. Always know who owes what.
          </p>
        </div>
        <div className="relative z-10 text-xs font-mono text-zinc-400 uppercase tracking-wider">
          Dispatch Operations Terminal
        </div>
      </div>

      {/* Right: form */}
      <div className="flex items-center justify-center p-6 bg-zinc-50">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="h-10 w-10 bg-amber-400 text-zinc-900 flex items-center justify-center">
              <Truck className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <div className="font-display font-black text-lg tracking-tight">
              FLINT TOWING
            </div>
          </div>

          <div className="flex items-center gap-2 mb-1">
            <Lock className="h-4 w-4 text-zinc-400" />
            <span className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
              Dispatcher Access
            </span>
          </div>
          <h2 className="font-display font-bold text-2xl tracking-tight text-zinc-900 mb-6">
            {mode === "login" ? "Sign in to your shift" : "Create dispatcher account"}
          </h2>

          <form onSubmit={submit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                  Name
                </label>
                <input
                  data-testid="register-name-input"
                  className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Jane Dispatcher"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                Email
              </label>
              <input
                data-testid="login-email-input"
                type="email"
                className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@flinttowing.com"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-[0.1em] text-zinc-500">
                Password
              </label>
              <input
                data-testid="login-password-input"
                type="password"
                className="mt-1 w-full bg-white border border-zinc-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div
                data-testid="login-error"
                className="bg-red-50 border border-red-300 text-red-700 text-sm px-3 py-2"
              >
                {error}
              </div>
            )}

            <button
              data-testid="login-submit-button"
              type="submit"
              disabled={loading}
              className="w-full bg-zinc-900 text-white px-4 py-3 text-sm font-semibold uppercase tracking-wide hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>

          <button
            data-testid="toggle-auth-mode"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
            className="mt-5 text-sm text-zinc-600 hover:text-zinc-900 transition-colors"
          >
            {mode === "login"
              ? "New dispatcher? Create an account"
              : "Already have an account? Sign in"}
          </button>
        </div>
      </div>
    </div>
  );
}
