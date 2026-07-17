import React, { useState } from "react";
import { motion } from "framer-motion";
import { Lock, Loader2, LogOut, ShieldAlert, Terminal } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

export const SessionTimeout: React.FC = () => {
  const { reauthenticate, logout, user } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Credentials required.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      await reauthenticate(password);
      navigate("/dashboard");
    } catch (err: any) {
      setError(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReturnToLogin = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="relative min-h-screen bg-[#02040a] flex flex-col justify-center items-center px-4 overflow-hidden font-sans">
      <div className="absolute inset-0 cyber-dot-grid opacity-85 z-0"></div>
      <div className="absolute inset-0 vignette-mask z-0"></div>

      {/* Tactile lock ring graphic */}
      <div className="absolute w-[450px] h-[450px] border border-red-500/5 rounded-full flex items-center justify-center animate-[spin_60s_linear_infinite] z-0">
        <div className="w-[430px] h-[430px] border border-dashed border-red-500/5 rounded-full"></div>
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md glass-panel tech-corners rounded-lg p-8 border border-red-500/20 shadow-2xl relative z-10"
      >
        <div className="scanline"></div>

        {/* Lock header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-full text-red-500 glow-red animate-pulse mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white uppercase tracking-wider">CONSOLE SESSION SUSPENDED</h2>
          <p className="text-xs text-slate-400 mt-2 max-w-xs leading-relaxed">
            Privileged dashboard node locked due to inactive compliance limits. Re-authorize to restore session.
          </p>
          
          {user && (
            <div className="mt-4 bg-slate-950/80 border border-slate-900 px-3.5 py-2 rounded flex items-center gap-3 w-full max-w-xs text-left">
              {user.profile?.avatar_url && (
                <img
                  src={user.profile.avatar_url}
                  alt="avatar"
                  className="w-8 h-8 rounded bg-slate-900 border border-slate-800"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.profile?.name}</div>
                <div className="text-[9px] text-slate-500 font-mono-security truncate">{user.email}</div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="mb-5 p-3 rounded bg-red-950/20 border border-red-500/25 text-red-200 text-xs font-mono-security flex gap-2">
            <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-red-400">ACCESS INHIBITED:</span> {error}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
              OPERATOR PASSKEY
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="••••••••••••"
              className="w-full tech-input px-3.5 py-2 text-xs text-white placeholder-slate-600 font-mono-security border-red-500/10 focus:border-red-500 focus:ring-1 focus:ring-red-500 focus:shadow-[0_0_12px_rgba(239,68,68,0.15)]"
              disabled={isLoading}
              required
              autoFocus
            />
          </div>

          {/* Locked state console diagnostics */}
          <div className="bg-slate-950/60 p-3 border border-slate-900 rounded-md font-mono-security text-[9px] text-slate-600 space-y-1">
            <div className="flex items-center gap-1.5 text-red-500/80">
              <Terminal className="w-3 h-3" />
              <span>DIAGNOSTIC: TIMEOUT_AUTO_LOCK_TRIGGERED</span>
            </div>
            <div>REMOTE TERMINAL CACHE: PRESERVED</div>
            <div>VERIFICATION LEDGER: STANDBY</div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-gradient-to-r from-red-950/40 to-red-900/40 hover:from-red-900/40 hover:to-red-800/40 border border-red-500/30 text-red-400 hover:text-red-300 font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider shadow-lg active:scale-[0.99] transition-all focus:outline-none flex items-center justify-center gap-2 cursor-pointer font-mono-security"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> RESUMING HANDSHAKE...
              </>
            ) : (
              "RE-AUTHORIZE CONSOLE NODE"
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-950 flex justify-center">
          <button
            onClick={handleReturnToLogin}
            className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 hover:text-white transition-colors uppercase tracking-wider font-mono-security focus:outline-none cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Authenticate another ID
          </button>
        </div>
      </motion.div>
    </div>
  );
};
