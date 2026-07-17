import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, ArrowLeft, Loader2, Check, X, KeyRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

export const ForgotPassword: React.FC = () => {
  const { forgotPassword, resetPassword } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(1); // 1 = Request, 2 = Verify & Reset, 3 = Success
  const [email, setEmail] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Password strength assessment logic
  const [strength, setStrength] = useState<{
    score: number; // 0 - 4
    label: string;
    color: string;
    hasMinLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSpecial: boolean;
  }>({
    score: 0,
    label: "Too Weak",
    color: "bg-red-500",
    hasMinLength: false,
    hasUpper: false,
    hasLower: false,
    hasNumber: false,
    hasSpecial: false,
  });

  useEffect(() => {
    const len = newPassword.length >= 8;
    const upper = /[A-Z]/.test(newPassword);
    const lower = /[a-z]/.test(newPassword);
    const num = /[0-9]/.test(newPassword);
    const spec = /[^A-Za-z0-9]/.test(newPassword);

    let score = 0;
    if (len) score += 1;
    if (upper && lower) score += 1;
    if (num) score += 1;
    if (spec) score += 1;

    let label = "Too Weak";
    let color = "bg-red-500";

    if (score === 1) {
      label = "Weak";
      color = "bg-orange-500";
    } else if (score === 2) {
      label = "Fair";
      color = "bg-yellow-500";
    } else if (score === 3) {
      label = "Strong";
      color = "bg-blue-500";
    } else if (score === 4) {
      label = "Cyber Compliant";
      color = "bg-green-500";
    }

    setStrength({
      score,
      label,
      color,
      hasMinLength: len,
      hasUpper: upper,
      hasLower: lower,
      hasNumber: num,
      hasSpecial: spec,
    });
  }, [newPassword]);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes("@")) {
      setError("Please enter a valid enterprise email address.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const msg = await forgotPassword(email);
      setInfo(msg);
      setStep(2);
    } catch (err: any) {
      setError(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otpCode.length !== 6) {
      setError("Verify code must be a 6-digit number.");
      return;
    }

    if (strength.score < 3) {
      setError("Your password is too weak. Ensure it matches banking regulations.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      await resetPassword(email, otpCode, newPassword);
      setStep(3);
    } catch (err: any) {
      setError(err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#02040a] flex flex-col justify-center items-center px-4 overflow-hidden font-sans">
      <div className="absolute inset-0 cyber-dot-grid opacity-85 z-0"></div>
      <div className="absolute inset-0 vignette-mask z-0"></div>

      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md glass-panel tech-corners rounded-lg p-8 border border-slate-800/80 shadow-2xl relative z-10"
      >
        <div className="scanline"></div>

        {/* Back navigation */}
        {step < 3 && (
          <button
            onClick={() => step === 2 ? setStep(1) : navigate("/login")}
            className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 hover:text-white transition-colors mb-6 uppercase tracking-wider font-mono-security focus:outline-none cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {step === 2 ? "Back to Email Check" : "Back to Credentials"}
          </button>
        )}

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step-request"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.25 }}
            >
              <div className="mb-6 flex items-center gap-3">
                <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-md text-blue-400">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white tracking-wide uppercase">RECOVERY DESK</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Identify your operator email to request credential revocation.
                  </p>
                </div>
              </div>

              {error && (
                <div className="mb-5 p-3 rounded bg-red-950/20 border border-red-500/25 text-red-200 text-xs font-mono-security">
                  <span className="font-semibold text-red-500">ALERT:</span> {error}
                </div>
              )}

              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
                    ENTERPRISE REGISTERED EMAIL
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    placeholder="username@sentinelai.bank"
                    className="w-full tech-input px-3.5 py-2 text-xs text-white placeholder-slate-600 font-mono-security"
                    disabled={isLoading}
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-blue-600 hover:bg-blue-500 border border-blue-500/30 text-white font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider shadow-lg active:scale-[0.99] transition-all focus:outline-none flex items-center justify-center gap-2 cursor-pointer font-mono-security"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> DISPATCHING SEARCH LINK...
                    </>
                  ) : (
                    "TRANSMIT RECOVERY KEY"
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-reset"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.25 }}
              className="space-y-5"
            >
              <div>
                <h2 className="text-base font-bold text-white tracking-wide uppercase">RE-AUTHORIZE SIGNATURE</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Enter 6-digit recovery code and configure security credentials.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded bg-red-950/20 border border-red-500/25 text-red-200 text-xs font-mono-security">
                  <span className="font-semibold text-red-500">ALERT:</span> {error}
                </div>
              )}

              {info && (
                <div className="p-3 rounded bg-blue-950/20 border border-blue-500/25 text-blue-200 text-xs">
                  {info}
                </div>
              )}

              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                {/* OTP code input */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
                    6-DIGIT RECOVERY CODE
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/[^0-9]/g, ""));
                      setError(null);
                    }}
                    placeholder="000000"
                    className="w-full tech-input px-3.5 py-2 text-center text-base font-bold tracking-widest text-white placeholder-slate-600 font-mono-security"
                    disabled={isLoading}
                    required
                  />
                </div>

                {/* New password */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
                    NEW SECURE PASSWORD
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="••••••••••••"
                    className="w-full tech-input px-3.5 py-2 text-xs text-white placeholder-slate-600 font-mono-security"
                    disabled={isLoading}
                    required
                  />
                </div>

                {/* Password strength checklist / metrics */}
                <div className="space-y-2.5 bg-slate-950/60 p-3.5 border border-slate-900 rounded-md font-mono-security text-xs">
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="text-slate-500 uppercase tracking-wider">REGULATORY COMPLEXITY:</span>
                    <span className={`font-semibold uppercase ${
                      strength.score <= 1 ? "text-red-400" : strength.score === 2 ? "text-yellow-400" : "text-green-400 text-glow-green"
                    }`}>
                      {strength.label}
                    </span>
                  </div>

                  {/* Grid Bars */}
                  <div className="grid grid-cols-4 gap-1">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-1.5 rounded-sm transition-all duration-300 ${
                          idx < strength.score ? strength.color : "bg-slate-900"
                        }`}
                      ></div>
                    ))}
                  </div>

                  {/* Criteria Checklist */}
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1 text-[9px] text-slate-500">
                    <div className={`flex items-center gap-1.5 ${strength.hasMinLength ? "text-emerald-400" : ""}`}>
                      {strength.hasMinLength ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      8+ characters
                    </div>
                    <div className={`flex items-center gap-1.5 ${strength.hasUpper && strength.hasLower ? "text-emerald-400" : ""}`}>
                      {strength.hasUpper && strength.hasLower ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      Case variance
                    </div>
                    <div className={`flex items-center gap-1.5 ${strength.hasNumber ? "text-emerald-400" : ""}`}>
                      {strength.hasNumber ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      Numbers [0-9]
                    </div>
                    <div className={`flex items-center gap-1.5 ${strength.hasSpecial ? "text-emerald-400" : ""}`}>
                      {strength.hasSpecial ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      Special character
                    </div>
                  </div>
                </div>

                {/* Confirm password */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
                    CONFIRM SECURE PASSWORD
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="••••••••••••"
                    className="w-full tech-input px-3.5 py-2 text-xs text-white placeholder-slate-600 font-mono-security"
                    disabled={isLoading}
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading || newPassword !== confirmPassword || strength.score < 3}
                  className="w-full bg-blue-600 hover:bg-blue-500 border border-blue-500/30 text-white font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider shadow-lg active:scale-[0.99] transition-all focus:outline-none flex items-center justify-center gap-2 cursor-pointer font-mono-security disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> SAVING LEDGER DATA...
                    </>
                  ) : (
                    "RESET CONSOLE KEY"
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step-success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
              className="py-6 text-center space-y-5"
            >
              <div className="flex justify-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 glow-green">
                  <ShieldCheck className="w-10 h-10" />
                </div>
              </div>
              
              <div className="space-y-2">
                <h2 className="text-base font-bold text-white tracking-wide uppercase">CREDENTIAL RESET OK</h2>
                <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                  Your security signature has been re-compiled and updated on the active directory.
                </p>
              </div>

              <button
                onClick={() => navigate("/login")}
                className="w-full bg-blue-600 hover:bg-blue-500 border border-blue-500/30 text-white font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider transition-all focus:outline-none cursor-pointer font-mono-security"
              >
                Launch Console Authorization
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
