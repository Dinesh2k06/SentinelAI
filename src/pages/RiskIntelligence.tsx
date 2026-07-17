import React, { useEffect, useState } from "react";
import { api } from "../utils/api";
import { formatTimeIST } from "../utils/dateHelper";
import { 
  ShieldAlert, Activity, Users, AlertOctagon, CornerDownRight, CheckSquare, Clock, ShieldCheck, TrendingUp, TrendingDown, ArrowRight, X
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface TopUser {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  score: number;
  trend: string;
}

interface DeptAverage {
  department: string;
  average_score: number;
  employee_count: number;
}

interface RiskBreakdown {
  top_high_risk_users: TopUser[];
  department_averages: DeptAverage[];
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
}

interface EmployeeRiskDetail {
  profile: {
    employee_id: string;
    current_score: number;
    trend: string;
    last_calculated: string;
  };
  contributors: {
    identity_risk: number;
    behaviour_risk: number;
    device_risk: number;
    location_risk: number;
    data_access_risk: number;
    privilege_risk: number;
    historical_risk: number;
  };
  prediction: {
    current_score: number;
    predicted_score: number;
    minutes_until_threshold: number;
    threshold_breached: boolean;
  };
  reasons: string[];
  recommendations: Array<{
    recommendation: string;
    severity: string;
    created_at: string;
  }>;
  history: Array<{
    timestamp: string;
    score: number;
    activity: string;
  }>;
}

export const RiskIntelligence: React.FC = () => {
  const [breakdown, setBreakdown] = useState<RiskBreakdown | null>(null);
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [riskDetail, setRiskDetail] = useState<EmployeeRiskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = async () => {
    try {
      const res = await api.get("/api/risk/breakdown");
      setBreakdown(res.data);
    } catch (err) {
      console.error("Failed to load risk telemetry", err);
    }
  };

  const handleSelectEmployee = async (employeeId: string) => {
    setSelectedEmpId(employeeId);
    setDetailLoading(true);
    setRiskDetail(null);
    try {
      const res = await api.get(`/api/risk/profile/${employeeId}`);
      setRiskDetail(res.data);
    } catch (err) {
      console.error("Failed to load employee risk baseline details", err);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 8000);
    return () => clearInterval(interval);
  }, []);

  const getRiskColorText = (score: number) => {
    if (score >= 80) return "text-rose-500 font-extrabold animate-pulse";
    if (score >= 60) return "text-orange-500 font-bold";
    if (score >= 40) return "text-amber-500 font-semibold";
    if (score >= 20) return "text-blue-400";
    return "text-emerald-400";
  };

  const getRiskBadgeStyle = (score: number) => {
    if (score >= 80) return "bg-rose-500/10 text-rose-400 border border-rose-500/20";
    if (score >= 60) return "bg-orange-500/10 text-orange-400 border border-orange-500/20";
    if (score >= 40) return "bg-amber-500/10 text-amber-400 border border-amber-500/20";
    if (score >= 20) return "bg-blue-500/10 text-blue-400 border border-blue-500/20";
    return "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20";
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev) {
      case "Critical": return "bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold animate-pulse";
      case "High": return "bg-orange-500/15 text-orange-400 border border-orange-500/20";
      case "Medium": return "bg-amber-500/10 text-amber-400 border border-amber-500/20";
      default: return "bg-slate-500/10 text-slate-400 border border-slate-500/10";
    }
  };

  const drawSpeedometerPath = (score: number) => {
    // Semi-circle path (SVG stroke-dasharray approach)
    // Radius = 40, Circumference = 2 * pi * 40 = 251.2 -> Semi circumference = 125.6
    const pct = Math.min(100, Math.max(0, score)) / 100;
    const offset = 125.6 - (125.6 * pct);
    return offset;
  };

  return (
    <div className="space-y-6">
      
      {/* 1. Global Risk Summary Counts */}
      {breakdown && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">CRITICAL SEVERITY (&gt;80)</span>
            <span className={`text-base font-bold block mt-1 ${breakdown.critical_count > 0 ? "text-rose-500 animate-pulse" : "text-white"}`}>
              {breakdown.critical_count} EMPLOYEES
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">HIGH SEVERITY (60-80)</span>
            <span className={`text-base font-bold block mt-1 ${breakdown.high_count > 0 ? "text-orange-500" : "text-white"}`}>
              {breakdown.high_count} ACTIVE
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">MEDIUM SEVERITY (40-60)</span>
            <span className="text-amber-500 text-base font-bold block mt-1">
              {breakdown.medium_count} DECTECTED
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">LOW SEVERITY (&lt;40)</span>
            <span className="text-emerald-400 text-base font-bold block mt-1">
              {breakdown.low_count} COMPLIANT
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">OVERALL RISK VELOCITY</span>
            <span className="text-white text-base font-bold block mt-1 flex items-center gap-1">
              <Activity className="w-4 h-4 text-blue-400" />
              STABLE SHIELD
            </span>
          </div>
        </div>
      )}

      {/* 2. Leaderboard & Department breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Top 10 High Risk Leaderboard */}
        <div className="lg:col-span-2 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
          <div className="flex items-center gap-2 justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Top 10 High-Risk Employees Leaderboard
              </h3>
            </div>
            <span className="text-[9px] uppercase text-slate-500 font-mono-security">
              Risk Priority List
            </span>
          </div>

          {breakdown && breakdown.top_high_risk_users.length === 0 ? (
            <div className="p-8 bg-slate-950/40 rounded border border-slate-900 text-center space-y-1 text-[10px] font-mono-security text-slate-600">
              [ NO PROFILE RISKS LOGGED ]
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-900 bg-slate-950/30 rounded">
              <table className="w-full text-left border-collapse text-[10px] font-mono-security table-layout-fixed">
                <thead>
                  <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 text-[8px] uppercase">
                    <th className="py-2.5 px-3 font-medium w-1/4">Employee</th>
                    <th className="py-2.5 px-3 font-medium w-1/4">Role & Dept</th>
                    <th className="py-2.5 px-3 font-medium w-1/6">Risk Index</th>
                    <th className="py-2.5 px-3 font-medium w-1/6">Trend</th>
                    <th className="py-2.5 px-3 font-medium text-right w-1/6">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/60">
                  {breakdown?.top_high_risk_users.map((item) => (
                    <tr key={item.employee_id} className="hover:bg-slate-950/70 transition-colors">
                      <td className="py-2 px-3 font-bold text-white">
                        {item.employee_id} <span className="font-normal text-slate-500 text-[9px] block">{item.name}</span>
                      </td>
                      <td className="py-2 px-3 text-slate-400">
                        {item.role} <span className="text-slate-600 text-[9px] block uppercase">{item.department}</span>
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${getRiskBadgeStyle(item.score)}`}>
                          {item.score.toFixed(1)}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <span className="flex items-center gap-1 text-[9px] text-slate-400">
                          {item.trend === "Increasing" ? (
                            <TrendingUp className="w-3.5 h-3.5 text-rose-400" />
                          ) : item.trend === "Decreasing" ? (
                            <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          {item.trend}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          onClick={() => handleSelectEmployee(item.employee_id)}
                          className="px-2.5 py-1 bg-blue-500/5 hover:bg-blue-500/10 border border-blue-500/15 hover:border-blue-500/30 text-blue-400 hover:text-blue-300 rounded font-mono-security text-[9px] cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Department averages list */}
        <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 flex flex-col">
          <div className="flex items-center gap-2 mb-4 justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Department Rankings
              </h3>
            </div>
            <span className="text-[9px] text-slate-500 font-mono-security">
              Index Score
            </span>
          </div>

          <div className="space-y-2.5 overflow-y-auto flex-1 pr-1 font-mono-security text-[10px]">
            {breakdown?.department_averages.map((d, index) => (
              <div key={d.department} className="p-2.5 bg-slate-950 border border-slate-900 rounded flex justify-between items-center transition-all hover:border-slate-800">
                <div>
                  <div className="font-bold text-slate-300 uppercase flex items-center gap-1.5">
                    <span className="text-slate-600 font-bold">#{index + 1}</span>
                    {d.department}
                  </div>
                  <div className="text-[9px] text-slate-500 mt-0.5 uppercase">
                    {d.employee_count} Employees profiled
                  </div>
                </div>

                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${getRiskBadgeStyle(d.average_score)}`}>
                  {d.average_score.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Deep Dive Employee Risk Inspector */}
      <AnimatePresence>
        {selectedEmpId && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-6"
          >
            <div className="flex justify-between items-center border-b border-slate-900 pb-3">
              <div className="flex items-center gap-2">
                <AlertOctagon className="w-5 h-5 text-rose-500" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono-security">
                  RISK ASSESSMENT CONSOLE // {selectedEmpId}
                </h3>
              </div>
              <button
                onClick={() => setSelectedEmpId(null)}
                className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-white transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading ? (
              <div className="py-12 text-center font-mono-security text-[11px] text-slate-500 uppercase tracking-widest animate-pulse">
                [ ALIGNING NEURAL SHIELDS // COMPUTING RISK INDEX ]
              </div>
            ) : riskDetail ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Column A: Live Speedometer Gauge & Prediction */}
                <div className="space-y-5 font-mono-security text-[11px]">
                  {/* Gauge card */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded flex flex-col items-center relative overflow-hidden">
                    <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2 self-start">
                      Dynamic Risk Score
                    </h4>

                    {/* SVG Gauge */}
                    <div className="relative w-44 h-24 flex items-center justify-center mt-3">
                      <svg className="w-full h-full text-slate-800" viewBox="0 0 100 50">
                        {/* Track */}
                        <path 
                          d="M 10,50 A 40,40 0 0,1 90,50" 
                          fill="none" 
                          stroke="currentColor" 
                          strokeWidth="8" 
                          strokeLinecap="round" 
                        />
                        {/* Indicator arc */}
                        <path 
                          d="M 10,50 A 40,40 0 0,1 90,50" 
                          fill="none" 
                          stroke="url(#risk-grad)" 
                          strokeWidth="8.2" 
                          strokeLinecap="round" 
                          strokeDasharray="125.6"
                          strokeDashoffset={drawSpeedometerPath(riskDetail.profile.current_score)}
                          className="transition-all duration-500"
                        />
                        <defs>
                          <linearGradient id="risk-grad" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#10b981" /> {/* emerald */}
                            <stop offset="40%" stopColor="#3b82f6" /> {/* blue */}
                            <stop offset="70%" stopColor="#f59e0b" /> {/* amber */}
                            <stop offset="90%" stopColor="#ef4444" /> {/* red */}
                            <stop offset="100%" stopColor="#ec4899" /> {/* magenta */}
                          </linearGradient>
                        </defs>
                      </svg>
                      
                      {/* Text */}
                      <div className="absolute bottom-1 text-center">
                        <span className={`text-2xl font-black ${getRiskColorText(riskDetail.profile.current_score)}`}>
                          {riskDetail.profile.current_score.toFixed(0)}
                        </span>
                        <span className="text-[8px] text-slate-500 block uppercase font-bold mt-0.5">
                          {riskDetail.profile.current_score >= 80 ? "CRITICAL" :
                           riskDetail.profile.current_score >= 60 ? "HIGH" :
                           riskDetail.profile.current_score >= 40 ? "MEDIUM" :
                           riskDetail.profile.current_score >= 20 ? "LOW" : "SAFE"}
                        </span>
                      </div>
                    </div>

                    <div className="w-full flex justify-between text-[8px] text-slate-500 font-bold mt-4 border-t border-slate-900 pt-3">
                      <span>0 SAFE</span>
                      <span>50 MED</span>
                      <span>100 CRIT</span>
                    </div>
                  </div>

                  {/* Prediction card */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded space-y-3">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
                      Holt-Winters Risk Forecast
                    </h4>
                    
                    {/* SVG Trend & Projection Graph */}
                    <div className="w-full h-24 bg-slate-950/40 border border-slate-900 rounded p-1.5 relative">
                      {riskDetail.history && riskDetail.history.length > 0 ? (
                        <svg className="w-full h-full text-slate-800" viewBox="0 0 200 80">
                          {/* Grid Lines */}
                          <line x1="0" y1="20" x2="200" y2="20" stroke="#111827" strokeWidth="0.5" strokeDasharray="2 2" />
                          <line x1="0" y1="40" x2="200" y2="40" stroke="#111827" strokeWidth="0.5" strokeDasharray="2 2" />
                          <line x1="0" y1="60" x2="200" y2="60" stroke="#111827" strokeWidth="0.5" strokeDasharray="2 2" />
                          
                          {/* Render Trend Lines */}
                          {(() => {
                            const scores = [...riskDetail.history].reverse().slice(-7).map(h => h.score);
                            if (scores.length === 0) return null;
                            const spacing = 160 / Math.max(1, scores.length - 1);
                            
                            // Historical line path
                            const points = scores.map((val, idx) => `${idx * spacing},${70 - (val / 100 * 60)}`).join(" ");
                            
                            // Forecast point coordinates
                            const lastX = (scores.length - 1) * spacing;
                            const lastY = 70 - (scores[scores.length - 1] / 100 * 60);
                            const forecastX = 190;
                            const forecastY = 70 - (riskDetail.prediction.predicted_score / 100 * 60);
                            
                            return (
                              <>
                                {/* Confidence Band */}
                                <polygon
                                  points={`${lastX},${lastY} ${forecastX},${Math.max(5, forecastY - 12)} ${forecastX},${Math.min(75, forecastY + 12)}`}
                                  fill="rgba(59, 130, 246, 0.08)"
                                  stroke="none"
                                />
                                
                                {/* Historical Line */}
                                <polyline
                                  fill="none"
                                  stroke="#3b82f6"
                                  strokeWidth="1.5"
                                  points={points}
                                />
                                
                                {/* Forecast Dotted Line */}
                                <line
                                  x1={lastX}
                                  y1={lastY}
                                  x2={forecastX}
                                  y2={forecastY}
                                  stroke="#ec4899"
                                  strokeWidth="1.5"
                                  strokeDasharray="3 3"
                                />
                                
                                {/* Historical Dot Points */}
                                {scores.map((val, idx) => (
                                  <circle
                                    key={idx}
                                    cx={idx * spacing}
                                    cy={70 - (val / 100 * 60)}
                                    r="2"
                                    fill="#2563eb"
                                  />
                                ))}
                                
                                {/* Forecast Endpoint Dot */}
                                <circle
                                  cx={forecastX}
                                  cy={forecastY}
                                  r="2.5"
                                  fill="#db2777"
                                />
                              </>
                            );
                          })()}
                        </svg>
                      ) : (
                        <div className="h-full flex items-center justify-center text-[8px] text-slate-700 uppercase">
                          [ Awaiting historical telemetry ]
                        </div>
                      )}
                    </div>
                    
                    <div className="space-y-2 text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">CURRENT SLOPE:</span>
                        <span className={`font-bold ${riskDetail.profile.trend === "Increasing" ? "text-rose-400" : "text-emerald-400"}`}>
                          {riskDetail.profile.trend}
                        </span>
                      </div>
                      
                      <div className="flex justify-between">
                        <span className="text-slate-500">FORECAST VALUE (5 min):</span>
                        <span className="text-slate-300 font-bold">{riskDetail.prediction.predicted_score.toFixed(1)}</span>
                      </div>
                      
                      {riskDetail.prediction.threshold_breached ? (
                        <div className="text-[9px] text-rose-400 bg-rose-500/10 border border-rose-500/20 p-2 rounded mt-2 font-bold animate-pulse text-center">
                          CRITICAL LIMIT (80) CURRENTLY BREACHED
                        </div>
                      ) : riskDetail.prediction.minutes_until_threshold > 0 ? (
                        <div className="text-[9px] text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2 rounded mt-2 font-semibold text-center animate-pulse">
                          LIMIT BREACH ESTIMATE: {riskDetail.prediction.minutes_until_threshold} MINUTES
                        </div>
                      ) : (
                        <div className="text-[9px] text-slate-500 bg-slate-900 border border-slate-800 p-2 rounded mt-2 text-center uppercase">
                          No threshold escalation predicted
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Column B: Contributors & Recommendations */}
                <div className="space-y-5 font-mono-security text-[11px]">
                  {/* Contributors progress bars */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded space-y-2.5">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-blue-400" />
                      Multidimensional Contributors
                    </h4>

                    {[
                      { name: "Identity Risk", val: riskDetail.contributors.identity_risk, col: "bg-blue-500" },
                      { name: "Behaviour Drift", val: riskDetail.contributors.behaviour_risk, col: "bg-purple-500" },
                      { name: "Device Trust", val: riskDetail.contributors.device_risk, col: "bg-cyan-500" },
                      { name: "Location Signature", val: riskDetail.contributors.location_risk, col: "bg-yellow-500" },
                      { name: "Data Access exfil", val: riskDetail.contributors.data_access_risk, col: "bg-rose-500" },
                      { name: "Privileged action", val: riskDetail.contributors.privilege_risk, col: "bg-orange-500" }
                    ].map((c) => (
                      <div key={c.name} className="space-y-1">
                        <div className="flex justify-between text-[9px]">
                          <span className="text-slate-500 uppercase">{c.name}</span>
                          <span className="text-slate-300 font-bold">{c.val.toFixed(0)}</span>
                        </div>
                        <div className="h-1 bg-slate-900 rounded overflow-hidden">
                          <div className={`h-full ${c.col}`} style={{ width: `${c.val}%` }}></div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Recommendations */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded space-y-2">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      AI Defensive Actions Recommended
                    </h4>

                    {riskDetail.recommendations.map((r, idx) => (
                      <div key={idx} className="p-2 border border-slate-900 rounded bg-slate-950/80 flex justify-between items-center gap-2">
                        <div className="flex items-center gap-2">
                          <CornerDownRight className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="text-[10px] text-slate-300">{r.recommendation}</span>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold shrink-0 ${getSeverityBadge(r.severity)}`}>
                          {r.severity}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Column C: Explainable AI & Timeline History */}
                <div className="space-y-5 font-mono-security text-[11px]">
                  {/* Explainable AI Checklist */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded h-56 overflow-y-auto space-y-2">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <CheckSquare className="w-3.5 h-3.5 text-blue-400" />
                      Explainable AI risk reasons (XAI)
                    </h4>

                    {riskDetail.reasons.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-wider">
                        [ NO RISKS DETECTED ]
                      </div>
                    ) : (
                      <div className="space-y-2 mt-1">
                        {riskDetail.reasons.map((r, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-[9px] text-slate-400 py-0.5">
                            <span className="text-rose-500 font-extrabold text-xs leading-none">✓</span>
                            <span>{r}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* History timeline log list */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded h-56 overflow-y-auto">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-400" />
                      Risk score evolution timeline
                    </h4>

                    {riskDetail.history.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-wider">
                        [ NO RISK TIMELINE LOGS YET ]
                      </div>
                    ) : (
                      <div className="space-y-2 mt-2">
                        {riskDetail.history.map((h, idx) => (
                          <div key={idx} className="flex justify-between items-center text-[9px] py-1 border-b border-slate-900">
                             <span className="text-slate-500 font-bold shrink-0">{formatTimeIST(h.timestamp)}</span>
                            <span className="text-slate-400 truncate max-w-[130px] font-semibold">{h.activity}</span>
                            <span className={`font-bold shrink-0 ${getRiskColorText(h.score)}`}>
                              SCORE: {h.score.toFixed(0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};


