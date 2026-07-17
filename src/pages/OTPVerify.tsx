import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Loader2, CheckCircle2, RefreshCw, Key } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { api } from "../utils/api";

export const OTPVerify: React.FC = () => {
  const { verifyOtp, otpRequired, otpEmail, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [otp, setOtp] = useState<string[]>(new Array(6).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [isResending, setIsResending] = useState<boolean>(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(300);
  
  const inputRefs = useRef<HTMLInputElement[]>([]);

  // Guard: redirect to login if OTP is not required and user is not authenticated
  useEffect(() => {
    if (!otpRequired && !isAuthenticated) {
      navigate("/login");
    }
  }, [otpRequired, isAuthenticated, navigate]);

  // Countdown timer
  useEffect(() => {
    if (timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [timeLeft]);

  // Format time (MM:SS)
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleChange = (element: HTMLInputElement, index: number) => {
    const val = element.value.replace(/[^0-9]/g, "");
    if (!val) return;

    const newOtp = [...otp];
    newOtp[index] = val.substring(val.length - 1);
    setOtp(newOtp);
    setError(null);

    // Jump to next input
    if (index < 5 && inputRefs.current[index + 1]) {
      inputRefs.current[index + 1].focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === "Backspace") {
      const newOtp = [...otp];
      newOtp[index] = "";
      setOtp(newOtp);
      
      // Jump to previous input
      if (index > 0 && inputRefs.current[index - 1]) {
        inputRefs.current[index - 1].focus();
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData("text").replace(/[^0-9]/g, "").substring(0, 6);
    if (pastedData.length === 6) {
      const newOtp = pastedData.split("");
      setOtp(newOtp);
      inputRefs.current[5].focus();
    }
  };

  const handleResend = async () => {
    if (timeLeft > 240) return;
    setIsResending(true);
    setError(null);
    setResendStatus(null);
    
    try {
      if (otpEmail) {
        await api.post("/api/auth/forgot-password", { email: otpEmail });
        setTimeLeft(300);
        setResendStatus("A new 6-digit security code has been transmitted.");
        setOtp(new Array(6).fill(""));
        inputRefs.current[0]?.focus();
      }
    } catch (err: any) {
      setError(err.message || "Failed to transmit security token");
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.join("");
    if (code.length !== 6) {
      setError("Please input the complete 6-digit code.");
      return;
    }

    if (timeLeft <= 0) {
      setError("MFA Session has expired. Please request a new security code.");
      return;
    }

    try {
      await verifyOtp(code);
      setIsSuccess(true);
      setTimeout(() => {
        navigate("/dashboard");
      }, 2000); // 2 seconds to let the security checklist animation play
    } catch (err: any) {
      setError(err);
      setOtp(new Array(6).fill(""));
      inputRefs.current[0]?.focus();
    }
  };

  // Calculate visual countdown percentage
  const timerPercentage = (timeLeft / 300) * 100;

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

        <AnimatePresence mode="wait">
          {!isSuccess ? (
            <motion.div
              key="otp-form"
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              {/* Return path */}
              <button
                onClick={() => navigate("/login")}
                className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 hover:text-white transition-colors mb-6 uppercase tracking-wider font-mono-security focus:outline-none cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Credentials
              </button>

              <div className="mb-6 flex items-center gap-3">
                <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-md text-blue-400">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white tracking-wide uppercase">IDENTITY MFA CHECK</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Code transmitted to: <span className="font-mono text-blue-400 text-glow-blue">{otpEmail}</span>
                  </p>
                </div>
              </div>

              {error && (
                <div className="mb-5 p-3 rounded bg-red-950/20 border border-red-500/25 text-red-200 text-xs font-mono-security">
                  <span className="font-semibold text-red-500">ALERT:</span> {error}
                </div>
              )}

              {resendStatus && (
                <div className="mb-5 p-3 rounded bg-blue-950/20 border border-blue-500/25 text-blue-200 text-xs font-mono-security">
                  <span className="font-semibold text-blue-400">INFO:</span> {resendStatus}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-6">
                {/* 6 Inputs */}
                <div className="flex justify-between gap-2" onPaste={handlePaste}>
                  {otp.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => { if (el) inputRefs.current[idx] = el; }}
                      type="text"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleChange(e.target, idx)}
                      onKeyDown={(e) => handleKeyDown(e, idx)}
                      className="w-11 h-14 bg-slate-950/90 border border-slate-800 rounded-md text-center text-xl font-bold text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all font-mono-security"
                      disabled={timeLeft <= 0}
                      autoFocus={idx === 0}
                    />
                  ))}
                </div>

                {/* Countdown Time Indicator */}
                <div className="space-y-2 bg-slate-950/60 p-3.5 border border-slate-900 rounded-md font-mono-security text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 uppercase text-[10px] tracking-wider">MFA Session Lifespan:</span>
                    <span className={`font-semibold ${timeLeft < 60 ? "text-red-400 animate-pulse" : "text-blue-400 text-glow-blue"}`}>
                      {formatTime(timeLeft)}
                    </span>
                  </div>
                  
                  {/* Linear Timer Indicator */}
                  <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-1000 ${timeLeft < 60 ? "bg-red-500 animate-pulse" : "bg-blue-600"}`}
                      style={{ width: `${timerPercentage}%` }}
                    ></div>
                  </div>
                </div>

                {/* Action panel */}
                <div className="flex justify-between items-center text-[10px] font-mono-security uppercase tracking-wider">
                  <span className="text-slate-500">DID NOT RECEIVE TOKEN?</span>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={timeLeft > 240 || isResending}
                    className={`inline-flex items-center gap-1 font-semibold transition-colors focus:outline-none cursor-pointer ${
                      timeLeft > 240
                        ? "text-slate-700 cursor-not-allowed"
                        : "text-blue-400 hover:text-blue-300"
                    }`}
                  >
                    {isResending ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    Request Token
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={timeLeft <= 0}
                  className="w-full bg-blue-600 hover:bg-blue-500 border border-blue-500/30 text-white font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider shadow-lg active:scale-[0.99] transition-all focus:outline-none flex items-center justify-center gap-2 cursor-pointer font-mono-security"
                >
                  VERIFY COMPLIANCE KEY
                </button>
              </form>
            </motion.div>
          ) : (
            <motion.div
              key="otp-success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-6 text-center space-y-5"
            >
              {/* Checkmark animation container */}
              <div className="flex justify-center">
                <motion.div
                  initial={{ rotate: 180, scale: 0.8 }}
                  animate={{ rotate: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 120 }}
                  className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 glow-green"
                >
                  <CheckCircle2 className="w-10 h-10" />
                </motion.div>
              </div>
              
              <div className="space-y-2">
                <h2 className="text-base font-bold text-white tracking-wide uppercase">SIGNATURE HANDSHAKE OK</h2>
                <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                  Cryptographic match confirmed. Access token generated and signed by SentinelAI Node.
                </p>
              </div>

              {/* simulated checklist */}
              <div className="max-w-xs mx-auto border border-slate-900 bg-slate-950 p-3 rounded-md text-[10px] text-left font-mono-security space-y-1.5 text-slate-500">
                <div className="flex items-center gap-2 text-emerald-400">
                  <span>✔</span>
                  <span>IP/USER AGENT CHECK PASSED</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400">
                  <span>✔</span>
                  <span>HARDWARE FINGERPRINT ENROLLED</span>
                </div>
                <div className="flex items-center gap-2 text-blue-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse shrink-0"></span>
                  <span>MOUNTING WORKSPACE CONSOLE...</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
