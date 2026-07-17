import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { motion, AnimatePresence } from "framer-motion";
import { Shield, Eye, EyeOff, Loader2, Info, Lock, Terminal, Activity, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useNavigate, Link } from "react-router-dom";

// Form validation schema
const loginSchema = zod.object({
  email: zod.string().email("Enter a valid enterprise email format"),
  password: zod.string().min(1, "Password is required"),
  rememberMe: zod.boolean().optional(),
});

type LoginFormFields = zod.infer<typeof loginSchema>;

const SECURITY_INSIGHTS = [
  {
    title: "Zero Trust Architecture",
    description: "SentinelAI enforces strict identity checkpoints. Privileged console access must be verified through hardware-tied digital signatures.",
    metric: "SIGNATURE CHECK: MANDATORY",
  },
  {
    title: "Insider Threat Detection",
    description: "Real-time behavioral scanning evaluates privilege anomalies, database access velocity, and security policy drift.",
    metric: "BEHAVIOR ANALYTICS: ONLINE",
  },
  {
    title: "Immutable Access Ledger",
    description: "All token requests, credential exchanges, and session cancellations are committed directly to cryptographically secured audit records.",
    metric: "COMPLIANCE ENGINE: AUDITED",
  },
];

export const Login: React.FC = () => {
  const { login, otpRequired, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [insightIndex, setInsightIndex] = useState<number>(0);
  const [systemTime, setSystemTime] = useState<string>("");

  // Update clock for operational realism
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setSystemTime(now.toISOString().replace("T", " ").substring(0, 19) + " UTC");
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormFields>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      rememberMe: true,
    },
  });

  // Handle redirects on successful auth
  useEffect(() => {
    if (otpRequired) {
      navigate("/otp-verify");
    } else if (isAuthenticated) {
      navigate("/dashboard");
    }
  }, [otpRequired, isAuthenticated, navigate]);

  // Insight rotator timer
  useEffect(() => {
    const timer = setInterval(() => {
      setInsightIndex((prev) => (prev + 1) % SECURITY_INSIGHTS.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  const onSubmit = async (data: LoginFormFields) => {
    setAuthError(null);
    try {
      await login(data.email, data.password);
    } catch (err: any) {
      setAuthError(err);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#02040a] flex flex-col md:flex-row overflow-hidden font-sans">
      {/* Visual Accents: Dot Matrix Grid + Vignette */}
      <div className="absolute inset-0 cyber-dot-grid opacity-85 z-0"></div>
      <div className="absolute inset-0 vignette-mask z-0"></div>
      
      {/* Left Column: Forms */}
      <div className="flex-1 flex flex-col justify-between items-center p-6 sm:p-10 md:p-12 lg:p-16 z-10 relative">
        {/* Form header system stats */}
        <div className="w-full flex items-center justify-between text-[10px] text-slate-500 font-mono-security border-b border-slate-900 pb-4">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 pulse-dot"></span>
            <span>NODE // SENTINEL-SECURE-ALPHA</span>
          </div>
          <div>{systemTime}</div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full max-w-md my-auto py-8"
        >
          {/* Brand header */}
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-md">
              <Shield className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-widest text-white font-mono-security">
                SENTINEL<span className="text-blue-500">AI</span>
              </h1>
              <p className="text-[9px] uppercase tracking-[0.3em] text-slate-500 font-mono-security">
                Insider Risk & Privileged Access Intelligence
              </p>
            </div>
          </div>

          {/* Form Card */}
          <div className="glass-panel tech-corners rounded-lg overflow-hidden relative border border-slate-800/80 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.8)]">
            <div className="scanline"></div>

            <div className="p-7">
              <div className="mb-6">
                <h2 className="text-base font-semibold text-white tracking-wide">SECURE CONSOLE LOGIN</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Provide credentials to launch compliance terminal.
                </p>
              </div>

              {authError && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="mb-5 p-3 rounded bg-red-950/20 border border-red-500/25 text-red-200 text-xs flex gap-2.5 items-start font-mono-security"
                >
                  <Lock className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-red-400">ALERT:</span> {authError}
                  </div>
                </motion.div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                {/* Email */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5 font-mono-security">
                    OPERATIONAL IDENTITY
                  </label>
                  <input
                    {...register("email")}
                    type="text"
                    placeholder="operator@sentinelai.bank"
                    className="w-full tech-input px-3.5 py-2 text-xs text-white placeholder-slate-600 font-mono-security"
                    disabled={isSubmitting}
                  />
                  {errors.email && (
                    <p className="text-red-400 text-[10px] mt-1 flex items-center gap-1 font-mono-security">
                      <Info className="w-3 h-3" /> {errors.email.message}
                    </p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-widest font-mono-security">
                      SECURE SIGNATURE
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-[10px] text-blue-400 hover:text-blue-300 font-mono-security transition-colors uppercase tracking-wider"
                    >
                      Recovery Path
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      {...register("password")}
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••••••"
                      className="w-full tech-input pl-3.5 pr-10 py-2 text-xs text-white placeholder-slate-600 font-mono-security"
                      disabled={isSubmitting}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2 text-slate-500 hover:text-slate-300 focus:outline-none cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-red-400 text-[10px] mt-1 flex items-center gap-1 font-mono-security">
                      <Info className="w-3 h-3" /> {errors.password.message}
                    </p>
                  )}
                </div>

                {/* Remember Me */}
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-slate-400 font-mono-security">
                    <input
                      {...register("rememberMe")}
                      type="checkbox"
                      className="rounded bg-slate-950 border-slate-800 text-blue-600 focus:ring-blue-600 focus:ring-offset-slate-950 w-3.5 h-3.5"
                    />
                    TRUST DEVICE HARDWARE
                  </label>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full mt-4 bg-blue-600 hover:bg-blue-500 border border-blue-500/30 text-white font-semibold py-2 px-4 rounded text-xs uppercase tracking-wider shadow-lg shadow-blue-600/10 hover:shadow-blue-500/20 active:scale-[0.99] transition-all focus:outline-none focus:ring-1 focus:ring-blue-500 flex items-center justify-center gap-2 cursor-pointer font-mono-security"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      SIGNING COMPLIANCE LEDGER...
                    </>
                  ) : (
                    "AUTHORIZE PRIVILEGES"
                  )}
                </button>
              </form>
            </div>
          </div>
        </motion.div>

        {/* Footer info block */}
        <div className="w-full flex justify-between items-center text-[9px] text-slate-600 font-mono-security border-t border-slate-950 pt-4">
          <div>ENCRYPTION SYSTEM: AES-GCM 256</div>
          <div>RESTRICTED CONSOLE LAYER 1</div>
        </div>
      </div>

      {/* Right Column: Premium Interactive Operations Grid */}
      <div className="hidden md:flex md:w-1/2 lg:w-3/5 bg-[#03060d] border-l border-slate-900 justify-center items-center p-12 relative overflow-hidden">
        {/* Ops Accents */}
        <div className="absolute inset-0 cyber-dot-grid-dense opacity-60 z-0"></div>
        <div className="absolute inset-0 cyber-stripes opacity-40 z-0"></div>
        <div className="absolute w-[600px] h-[600px] rounded-full bg-blue-500/5 blur-[120px] -top-1/4 -right-1/4 pulse-glow-bg z-0"></div>
        
        {/* Core Console SVG Shield Visualizer */}
        <div className="absolute w-[500px] h-[500px] border border-slate-900 rounded-full flex items-center justify-center z-0">
          <div className="absolute inset-0 flex items-center justify-center animate-[spin_50s_linear_infinite]">
            <svg className="w-full h-full text-slate-800/15" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="49" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3, 3" />
              <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="1, 8" />
            </svg>
          </div>
          <div className="absolute inset-0 flex items-center justify-center animate-[spin_30s_linear_reverse_infinite]">
            <svg className="w-4/5 h-4/5 text-blue-900/10" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="0.5" />
              <path d="M 50 5 A 45 45 0 0 1 95 50" fill="none" stroke="rgba(59,130,246,0.3)" strokeWidth="1.5" />
            </svg>
          </div>
        </div>

        <div className="max-w-md text-left z-10 w-full flex flex-col justify-between h-[450px] relative">
          {/* Header Metric Console */}
          <div className="grid grid-cols-3 gap-4 border border-slate-900 bg-slate-950/80 p-4 rounded-md font-mono-security text-[10px] backdrop-blur-md">
            <div>
              <span className="text-slate-500 block uppercase">THREAT INDEX</span>
              <span className="text-emerald-400 font-bold flex items-center gap-1 mt-1 text-glow-green">
                <Activity className="w-3.5 h-3.5" /> 0.02% (NOM)
              </span>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">SECURE NODES</span>
              <span className="text-white font-bold block mt-1">14 ACTIVE</span>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">AI ENGINE</span>
              <span className="text-blue-400 font-bold block mt-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-500" /> SECURE
              </span>
            </div>
          </div>

          {/* Rotating Insight Section */}
          <div className="bg-slate-950/50 p-6 border border-slate-900/50 rounded-lg backdrop-blur-md">
            <AnimatePresence mode="wait">
              <motion.div
                key={insightIndex}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.4 }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] tracking-widest uppercase bg-blue-950/50 border border-blue-900/40 text-blue-400 px-2 py-0.5 rounded font-mono-security">
                    {SECURITY_INSIGHTS[insightIndex].metric}
                  </span>
                </div>
                
                <h3 className="text-xl font-bold text-white tracking-wide leading-tight">
                  {SECURITY_INSIGHTS[insightIndex].title}
                </h3>
                
                <p className="text-slate-400 text-xs leading-relaxed">
                  {SECURITY_INSIGHTS[insightIndex].description}
                </p>
              </motion.div>
            </AnimatePresence>

            {/* Slider Dots */}
            <div className="flex gap-2 mt-6">
              {SECURITY_INSIGHTS.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setInsightIndex(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === insightIndex ? "w-6 bg-blue-500" : "w-1.5 bg-slate-800 hover:bg-slate-700"
                  }`}
                ></button>
              ))}
            </div>
          </div>

          {/* Operations guidelines info */}
          <div className="text-[10px] text-slate-500 font-mono-security space-y-1.5 border-t border-slate-950 pt-4">
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-blue-500" />
              <span>TERMINAL STATUS: READY FOR CRYPTO AUTHORIZATION</span>
            </div>
            <div className="text-slate-600">
              WARNING: Unauthorized console entries are logged and reported automatically.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
