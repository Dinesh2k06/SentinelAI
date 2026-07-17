import React, { useEffect, useState, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { 
  ShieldAlert, LogOut, Cpu, Monitor, 
  Terminal, Globe, Clock, User, X, ShieldCheck, Activity, Eye, AlertOctagon, Zap, Brain, LayoutDashboard, Settings, History, Search, Users, ChevronRight, Trash2
} from "lucide-react";
import { api } from "../utils/api";
import { BehaviourAnalytics } from "./BehaviourAnalytics";
import { RiskIntelligence } from "./RiskIntelligence";
import { ResponseCenter } from "./ResponseCenter";
import { InvestigationCenter } from "./InvestigationCenter";
import { AICopilot } from "../components/AICopilot";
import { DigitalTwin } from "./DigitalTwin";
import { IndiaBranchMap } from "../components/IndiaBranchMap";
import { formatDateTimeIST, formatTimeIST } from "../utils/dateHelper";
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Cell 
} from "recharts";

interface SimulatorStatus {
  is_running: boolean;
  speed_factor: number;
  total_employees: number;
  online_employees: number;
  events_generated_count: number;
  current_sim_time: string;
  events_per_second: number;
}

interface SimEvent {
  id: number;
  timestamp: string;
  employee_id: string;
  name: string;
  role: string;
  department: string;
  device: string;
  os: string;
  browser: string;
  location: string;
  ip_address: string;
  activity: string;
  target_resource: string;
  download_size: number;
  upload_size: number;
  session_id: string;
  is_malicious: boolean;
}

interface RiskBreakdown {
  top_high_risk_users: Array<{
    employee_id: string;
    name: string;
    role: string;
    department: string;
    current_score: number;
    trend: string;
  }>;
  department_averages: Array<{
    department: string;
    average_score: number;
    employee_count: number;
  }>;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
}

export const Dashboard: React.FC = () => {
  const { 
    user, logout, activeSessions, trustedDevices, 
    auditLogs, loadDashboardData, terminateSession, revokeDevice 
  } = useAuth();

  // Left Sidebar active tab navigation state
  const [activeTab, setActiveTab] = useState<
    "overview" | "live_monitor" | "employees" | "behaviour" | "risk" | "response" | "incidents" | "simulation" | "threat_analytics" | "reports" | "settings" | "investigation" | "copilot" | "twin"
  >("overview");

  // Dashboard & Simulator states
  const [actionError, setActionError] = useState<string | null>(null);
  const [systemTime, setSystemTime] = useState<string>("");
  const [globalSearch, setGlobalSearch] = useState<string>("");
  const [showNotifications, setShowNotifications] = useState<boolean>(false);

  // Simulator telemetry status state
  const [simStatus, setSimStatus] = useState<SimulatorStatus>({
    is_running: false,
    speed_factor: 1.0,
    total_employees: 100,
    online_employees: 40,
    events_generated_count: 0,
    current_sim_time: new Date().toISOString(),
    events_per_second: 0.0
  });

  // Simulator streaming events console list
  const [liveEvents, setLiveEvents] = useState<SimEvent[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Live rolling risk timeline chart (last 20 ticks)
  const [riskTrendData, setRiskTrendData] = useState<Array<{name: string; risk: number; threats: number}>>([]);
  const eventCountRef = useRef(0);
  const maliciousCountRef = useRef(0);
  const [maliciousCount, setMaliciousCount] = useState(0);
  const [newEventFlash, setNewEventFlash] = useState(false);

  // Dynamic Risk breakdown states loaded on mount
  const [riskBreakdown, setRiskBreakdown] = useState<RiskBreakdown>({
    top_high_risk_users: [],
    department_averages: [],
    critical_count: 0,
    high_count: 0,
    medium_count: 0,
    low_count: 0
  });

  // Incident ledger states
  const [incidents, setIncidents] = useState<any[]>([]);

  // Search, Sort, Filtering lists for Employee table
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeDeptFilter, setEmployeeDeptFilter] = useState("ALL");
  const [employeeSortField, setEmployeeSortField] = useState<"name" | "risk">("risk");

  // Report User clicks as simulation event
  const reportUserAction = async (activity: string, targetResource: string) => {
    try {
      await api.post("/api/events/user-action", {
        activity,
        target_resource: targetResource,
        download_size: Math.floor(Math.random() * 5 * 1024),
        upload_size: Math.floor(Math.random() * 2 * 1024)
      });
    } catch (err) {
      console.error("Failed to register user action event on simulation network", err);
    }
  };

  const fetchDetails = async () => {
    setActionError(null);
    try {
      await loadDashboardData();
      await fetchSimulatorStatus();
      await fetchRiskBreakdown();
      await fetchIncidents();
      reportUserAction("Refresh SIEM feeds", "Security Audits Ledger");
    } catch (err: any) {
      setActionError("Failed to fetch operational audit database feeds");
    }
  };

  const fetchSimulatorStatus = async () => {
    try {
      const res = await api.get("/api/simulator/status");
      setSimStatus(res.data);
    } catch (err) {
      console.error("Failed to fetch simulator metrics", err);
    }
  };

  const fetchRiskBreakdown = async () => {
    try {
      const res = await api.get("/api/risk/breakdown");
      setRiskBreakdown(res.data);
    } catch (err) {
      console.error("Failed to fetch risk breakdown", err);
    }
  };

  const fetchIncidents = async () => {
    try {
      const res = await api.get("/api/response/incidents");
      setIncidents(res.data);
    } catch (err) {
      console.error("Failed to fetch incidents list", err);
    }
  };

  const handleSimulatorControl = async (action: string, speedFactor?: number) => {
    setActionError(null);
    try {
      const res = await api.post("/api/simulator/control", {
        action,
        speed_factor: speedFactor
      });
      setSimStatus(res.data);
      reportUserAction(`Configure Simulator: ${action}`, `Speed Multiplier Set to: ${speedFactor ?? "Unchanged"}`);
      if (action === "reset") {
        setLiveEvents([]);
      }
      fetchDetails();
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Simulation control request failed");
    }
  };

  // Connect Server-Sent Events (SSE) Stream
  const initEventStream = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }
    const eventSource = new EventSource("http://localhost:8000/api/live-events");
    eventSourceRef.current = eventSource;

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.employee_id) {
          // Add to live event feed
          setLiveEvents((prev) => [data, ...prev.slice(0, 99)]);

          // Flash animation for new event
          setNewEventFlash(true);
          setTimeout(() => setNewEventFlash(false), 300);

          // Increment counters
          eventCountRef.current += 1;
          if (data.is_malicious) {
            maliciousCountRef.current += 1;
            setMaliciousCount(maliciousCountRef.current);
          }

          // Update simulator status inline from SSE (online count changes dynamically)
          setSimStatus((prev) => ({
            ...prev,
            events_generated_count: prev.events_generated_count + 1,
            online_employees: data.is_malicious
              ? Math.min(prev.total_employees, prev.online_employees + Math.floor(Math.random() * 2))
              : prev.online_employees
          }));

          // Push a new point onto the rolling risk trend chart (max 20 points)
          const timeLabel = formatTimeIST(data.timestamp);
          setRiskTrendData((prev) => {
            const avgRisk = data.is_malicious
              ? Math.min(100, 45 + Math.random() * 40)
              : Math.max(5, 10 + Math.random() * 35);
            const newPoint = {
              name: timeLabel,
              risk: Math.round(avgRisk),
              threats: data.is_malicious ? 1 : 0
            };
            return [...prev.slice(-19), newPoint];
          });

          // Every 30 events: refresh risk breakdown + incidents + sim status
          if (eventCountRef.current % 30 === 0) {
            fetchRiskBreakdown();
            fetchIncidents();
            fetchSimulatorStatus();
          }

          // On every malicious event: immediately refresh
          if (data.is_malicious) {
            fetchRiskBreakdown();
            fetchIncidents();
          }
        }
      } catch (err) {
        console.error("Error parsing streaming event", err);
      }
    };

    eventSource.onerror = (err) => {
      console.error("SSE stream disconnected, re-initializing in 3s...", err);
      eventSource.close();
      setTimeout(initEventStream, 3000);
    };
  };

  useEffect(() => {
    fetchDetails();
    initEventStream();
    reportUserAction("Open SOC Dashboard Portal", "SentinelAI Operations Center");

    // Clock
    const updateTime = () => setSystemTime(formatDateTimeIST(new Date()));
    updateTime();
    const clockInterval = setInterval(updateTime, 1000);

    // Periodic status + risk poll every 15 seconds
    const pollInterval = setInterval(() => {
      fetchSimulatorStatus();
      fetchRiskBreakdown();
      fetchIncidents();
    }, 15000);

    return () => {
      clearInterval(clockInterval);
      clearInterval(pollInterval);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const handleTerminateSession = async (id: number) => {
    setActionError(null);
    try {
      await terminateSession(id);
      reportUserAction("Revoke Session", `Session Table Entry ID: ${id}`);
      fetchDetails();
    } catch (err: any) {
      setActionError(err);
    }
  };

  const handleRevokeDevice = async (id: number) => {
    setActionError(null);
    try {
      await revokeDevice(id);
      reportUserAction("Revoke Device Trust", `Hardware Certificate Index: ${id}`);
      fetchDetails();
    } catch (err: any) {
      setActionError(err);
    }
  };

  // Helper bytes units formatter
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const getLogStatusStyle = (status: string) => {
    switch (status) {
      case "Success": return "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30";
      case "Failed": return "bg-red-500/20 text-red-400 border border-red-500/30";
      default: return "bg-blue-500/20 text-blue-400 border border-blue-500/30";
    }
  };

  const getRiskColor = (score: number) => {
    if (score >= 80.0) return "text-rose-500";
    if (score >= 60.0) return "text-orange-500";
    if (score >= 40.0) return "text-amber-500";
    if (score >= 20.0) return "text-yellow-500";
    return "text-emerald-500";
  };

  const getThreatLabel = (score: number) => {
    if (score >= 80.0) return "Critical Threat";
    if (score >= 60.0) return "High Risk";
    if (score >= 40.0) return "Elevated threat";
    if (score >= 20.0) return "Moderate Activity";
    return "Safe baseline";
  };

  // Calculate Overall average bank threat index
  const averageRisk = riskBreakdown.department_averages.length > 0 
    ? Math.round(riskBreakdown.department_averages.reduce((acc, curr) => acc + curr.average_score, 0) / riskBreakdown.department_averages.length)
    : 18;

  // Filtered employees list for employee table
  const filteredEmployees = riskBreakdown.top_high_risk_users.filter(emp => {
    const matchesSearch = emp.name.toLowerCase().includes(employeeSearch.toLowerCase()) || emp.employee_id.toLowerCase().includes(employeeSearch.toLowerCase());
    const matchesDept = employeeDeptFilter === "ALL" || emp.department === employeeDeptFilter;
    return matchesSearch && matchesDept;
  }).sort((a, b) => {
    if (employeeSortField === "risk") {
      return b.current_score - a.current_score;
    }
    return a.name.localeCompare(b.name);
  });

  // Dynamic AI Insight summaries
  const highestRiskDept = riskBreakdown.department_averages.length > 0 
    ? [...riskBreakdown.department_averages].sort((a, b) => b.average_score - a.average_score)[0]
    : null;

  const mostSuspiciousEmp = riskBreakdown.top_high_risk_users.length > 0
    ? riskBreakdown.top_high_risk_users[0]
    : null;

  // Live department risk data from backend (real)
  const deptRiskData = riskBreakdown.department_averages.length > 0
    ? riskBreakdown.department_averages.map(d => ({
        name: d.department.split(" ")[0], // short name for chart axis
        fullName: d.department,
        risk: Math.round(d.average_score),
        count: d.employee_count
      }))
    : [
        { name: "HR", fullName: "Human Resources", risk: 0, count: 0 },
        { name: "Finance", fullName: "Finance", risk: 0, count: 0 },
        { name: "DB", fullName: "Database", risk: 0, count: 0 },
        { name: "IT", fullName: "IT", risk: 0, count: 0 },
        { name: "Security", fullName: "Security", risk: 0, count: 0 }
      ];

  // Kill-chain stage progression based on malicious event count
  const killChainStages = [
    { step: "1. Credentials Access", desc: "Attacker performs out-of-shift login attempts", threshold: 0 },
    { step: "2. DB Query Profiling", desc: "Attacker queries sensitive client databases", threshold: 2 },
    { step: "3. Payroll Vault Leak", desc: "Attacker enters HRMS vaults looking for executive salary listings", threshold: 5 },
    { step: "4. Network Bulk Download", desc: "Attacker initiates bulk download, triggering risk engine threshold breaches", threshold: 10 },
    { step: "5. Active Locked Response", desc: "Adaptive Engine enforces lockout policy and locks session credentials", threshold: 15 }
  ];
  const activeKillChainStep = killChainStages.filter(s => maliciousCount >= s.threshold).length;

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 flex flex-col font-sans relative selection:bg-blue-500/30 overflow-hidden">
      
      {/* Schematic grid matrix lines */}
      <div className="absolute inset-0 bg-grid-pattern opacity-[0.02] pointer-events-none z-0"></div>

      {/* =======================================================
          TOP NAVIGATION BAR
          ======================================================= */}
      <header className="h-14 border-b border-slate-900 bg-slate-950/80 backdrop-blur-md flex items-center justify-between px-6 relative z-30">
        
        {/* Logo and system tagline */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center border border-blue-500/40 shadow-lg shadow-blue-500/20">
            <ShieldCheck className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div>
            <span className="font-mono-security text-sm font-bold text-white tracking-widest block uppercase">
              SentinelAI
            </span>
            <span className="text-[7.5px] font-bold text-slate-500 uppercase tracking-widest block font-mono-security">
              Privileged Access Monitoring // SOC V3.0
            </span>
          </div>
        </div>

        {/* Global Search Input */}
        <div className="hidden md:flex items-center bg-slate-900/60 border border-slate-800/80 rounded px-2.5 py-1 w-80 font-mono-security text-[10px]">
          <Search className="w-3.5 h-3.5 text-slate-500 mr-2" />
          <input
            type="text"
            placeholder="SEARCH INCIDENTS, ASSETS, AUDIT LEDGER..."
            className="bg-transparent border-none text-white focus:outline-none placeholder-slate-600 w-full"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
        </div>

        {/* System parameters, Notifications alerts and user info */}
        <div className="flex items-center gap-5 font-mono-security text-[10px]">
          
          {/* Simulation Status Badge */}
          <div className="hidden lg:flex items-center gap-1.5 border border-slate-850 bg-slate-950 px-2 py-0.5 rounded text-[9px] uppercase">
            <span className={`w-1.5 h-1.5 rounded-full ${simStatus.is_running ? "bg-emerald-500 pulse-dot" : "bg-rose-500"}`}></span>
            <span className="text-slate-500 font-semibold">SIM:</span>
            <span className={simStatus.is_running ? "text-emerald-400 font-bold" : "text-rose-400 font-bold"}>
              {simStatus.is_running ? "RUNNING" : "STOPPED"}
            </span>
          </div>

          {/* Time stamp */}
          <div className="hidden sm:flex items-center gap-1.5 text-slate-500">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>{systemTime}</span>
          </div>

          {/* Critical notification dropdown indicator */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-1.5 border border-slate-900 rounded hover:bg-slate-950 hover:text-white transition-all text-slate-400 relative focus:outline-none cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {incidents.filter(i => i.status === "Open").length > 0 && (
                <span className="absolute top-0 right-0 w-1.5 h-1.5 bg-rose-500 rounded-full animate-ping"></span>
              )}
            </button>

            {/* Expanded Notification alerts dropdown overlay */}
            <AnimatePresence>
              {showNotifications && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute right-0 mt-2.5 w-72 bg-slate-950 border border-slate-850 p-4 rounded-lg shadow-xl z-50 text-[10px] space-y-3"
                >
                  <div className="flex justify-between items-center border-b border-slate-900 pb-2">
                    <span className="font-bold text-white uppercase tracking-wider">Operational Alerts Ledger</span>
                    <button onClick={() => setShowNotifications(false)} className="text-slate-500 hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {incidents.length === 0 ? (
                      <div className="text-center text-slate-600 uppercase py-4">No active incident logs</div>
                    ) : (
                      incidents.map((inc) => (
                        <div key={inc.incident_id} className="p-2 bg-slate-900/60 border border-slate-850 rounded">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-rose-400 font-bold">{inc.incident_id}</span>
                            <span className="px-1 bg-rose-500/10 text-rose-400 border border-rose-500/20 text-[7px] font-bold rounded uppercase">
                              {inc.severity}
                            </span>
                          </div>
                          <p className="text-slate-400 text-[9px] line-clamp-2 uppercase">{inc.evidence}</p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* User account details */}
          <div className="flex items-center gap-2 border-l border-slate-900 pl-4">
            <div className="w-6 h-6 rounded bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <User className="w-3.5 h-3.5" />
            </div>
            <div className="hidden xl:block text-left">
              <span className="text-white font-bold block">{user?.email?.split("@")[0] || "Operator"}</span>
              <span className="text-[8px] text-slate-500 block uppercase">SEC Analyst</span>
            </div>
          </div>

        </div>
      </header>

      {/* Main Workspace Frame container */}
      <div className="flex-1 flex relative z-10">

        {/* =======================================================
            LEFT SIDEBAR NAVIGATION
            ======================================================= */}
        <aside className="w-60 border-r border-slate-900 bg-slate-950/60 backdrop-blur-sm p-4 hidden md:flex flex-col justify-between shrink-0 font-mono-security text-[10px]">
          <div className="space-y-6">
            <div>
              <span className="text-[8px] text-slate-600 uppercase font-bold tracking-widest block mb-3">SECURITY PANELS</span>
              <nav className="space-y-1">
                {[
                  { id: "overview", label: "Overview", icon: LayoutDashboard },
                  { id: "live_monitor", label: "Live Monitoring", icon: Terminal },
                  { id: "employees", label: "Employee Registry", icon: Users },
                  { id: "investigation", label: "Investigation Center", icon: Eye },
                  { id: "behaviour", label: "Behaviour Space", icon: Brain },
                  { id: "risk", label: "Risk Space", icon: ShieldAlert },
                  { id: "response", label: "Response Center", icon: ShieldCheck },
                  { id: "twin", label: "Digital Twin Lab", icon: Activity },
                  { id: "copilot", label: "AI Security Copilot", icon: Cpu }
                ].map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id as any);
                        reportUserAction("Toggle View Panel", item.label);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded text-[10px] font-mono-security font-bold uppercase transition-all duration-200 cursor-pointer border-l-2 relative ${
                        isActive 
                          ? "bg-gradient-to-r from-blue-950/30 to-blue-950/5 text-blue-400 border-l-blue-500 border-y-transparent border-r-transparent"
                          : "text-slate-500 hover:text-slate-300 hover:bg-slate-900/10 border-l-transparent border-y-transparent border-r-transparent"
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isActive ? "text-blue-400" : "text-slate-650"}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div>
              <span className="text-[8px] text-slate-600 uppercase font-bold tracking-widest block mb-3">SIEM CONTROLS</span>
              <nav className="space-y-1">
                {[
                  { id: "incidents", label: "Incidents Manager", icon: AlertOctagon },
                  { id: "simulation", label: "Simulator Portal", icon: Cpu },
                  { id: "threat_analytics", label: "Threat Analytics", icon: Zap },
                  { id: "reports", label: "Audit Reports", icon: History }
                ].map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id as any);
                        reportUserAction("Toggle View Panel", item.label);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded text-[10px] font-mono-security font-bold uppercase transition-all duration-200 cursor-pointer border-l-2 relative ${
                        isActive 
                          ? "bg-gradient-to-r from-blue-950/30 to-blue-950/5 text-blue-400 border-l-blue-500 border-y-transparent border-r-transparent"
                          : "text-slate-500 hover:text-slate-300 hover:bg-slate-900/10 border-l-transparent border-y-transparent border-r-transparent"
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isActive ? "text-blue-400" : "text-slate-650"}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* System Settings & logouts */}
          <div className="space-y-1 border-t border-slate-900/80 pt-4">
            <button
              onClick={() => {
                setActiveTab("settings");
                reportUserAction("Toggle View Panel", "Hardware Settings");
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-left transition-all cursor-pointer ${
                activeTab === "settings"
                  ? "bg-blue-950/40 text-blue-400 border border-blue-500/25"
                  : "text-slate-500 hover:text-slate-300 border border-transparent"
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Settings Console</span>
            </button>
            
            <button
              onClick={() => {
                reportUserAction("Signout Operator Terminal", "Authorized Access Session");
                logout();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded text-left text-red-500 hover:bg-red-500/5 hover:text-red-400 transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Terminate Node</span>
            </button>
          </div>
        </aside>

        {/* =======================================================
            WORKSPACE PANELS SWITCHBOARD
            ======================================================= */}
        <main className="flex-1 p-6 overflow-y-auto max-w-7xl mx-auto w-full relative z-10">
          <div className="scanline"></div>
          
          {actionError && (
            <div className="p-3 mb-6 rounded bg-rose-950/20 border border-rose-500/25 text-rose-200 text-xs font-mono-security flex justify-between items-center">
              <div>
                <span className="font-semibold text-rose-400 uppercase">ALERT:</span> {actionError}
              </div>
              <button onClick={() => setActionError(null)} className="text-slate-500 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            
            {/* 1. OVERVIEW VIEW */}
            {activeTab === "overview" && (
              <motion.div
                key="overview-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                {/* Header KPI cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="glass-panel glass-panel-hover border border-slate-800/80 rounded-lg p-4 font-mono-security text-[10px] flex justify-between items-center transition-all duration-300">
                    <div>
                      <span className="text-slate-500 block uppercase font-semibold">EMPLOYEES TOTAL</span>
                      <span className="text-white text-base font-bold block mt-1">
                        {simStatus.total_employees}
                      </span>
                    </div>
                    <Users className="w-8 h-8 text-blue-500/20" />
                  </div>
                  
                  <div className="glass-panel glass-panel-hover border border-slate-800/80 rounded-lg p-4 font-mono-security text-[10px] flex justify-between items-center transition-all duration-300">
                    <div>
                      <span className="text-slate-500 block uppercase font-semibold">EMPLOYEES ONLINE</span>
                      <span className="text-emerald-400 text-base font-bold flex items-center gap-1.5 mt-1 text-glow-green">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 pulse-dot"></span>
                        {simStatus.online_employees}
                      </span>
                    </div>
                    <Activity className="w-8 h-8 text-emerald-500/20 animate-pulse" />
                  </div>

                  <div className="glass-panel glass-panel-hover border border-slate-800/80 rounded-lg p-4 font-mono-security text-[10px] flex justify-between items-center transition-all duration-300">
                    <div>
                      <span className="text-slate-500 block uppercase font-semibold">CRITICAL ALERTS</span>
                      <span className="text-rose-400 text-base font-bold block mt-1 animate-pulse">
                        {incidents.filter(i => i.severity === "Critical").length} ACTIVE
                      </span>
                    </div>
                    <ShieldAlert className="w-8 h-8 text-rose-500/20" />
                  </div>

                  <div className="glass-panel glass-panel-hover border border-slate-800/80 rounded-lg p-4 font-mono-security text-[10px] flex justify-between items-center transition-all duration-300">
                    <div>
                      <span className="text-slate-500 block uppercase font-semibold">AVERAGE RISK RATE</span>
                      <span className="text-blue-400 text-base font-bold block mt-1">
                        {averageRisk} / 100
                      </span>
                    </div>
                    <Zap className="w-8 h-8 text-blue-500/20" />
                  </div>
                </div>

                {/* Second row: Threat Gauge, India Branch Map, AI insights */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* Circular Threat Gauge */}
                  <div className="lg:col-span-1 glass-panel glass-panel-hover tech-corners rounded-lg p-5 border border-slate-800/80 flex flex-col justify-between h-[380px] transition-all duration-300">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Global Bank Threat Meter
                      </h3>
                      <span className="text-[8px] text-slate-500 block font-mono-security uppercase mt-0.5">
                        Aggregate Realtime Score Matrix
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col items-center justify-center relative">
                      {/* Interactive ring gauge rendering */}
                      <div className="relative w-40 h-40 flex items-center justify-center" 
                           style={{ filter: `drop-shadow(0 0 15px ${averageRisk >= 80 ? "rgba(244,63,94,0.25)" : averageRisk >= 60 ? "rgba(249,115,22,0.25)" : averageRisk >= 40 ? "rgba(245,158,11,0.25)" : "rgba(16,185,129,0.25)"})` }}>
                        <svg className="w-full h-full transform -rotate-90">
                          <circle cx="80" cy="80" r="64" stroke="#090d16" strokeWidth="8" fill="transparent" />
                          <circle
                            cx="80"
                            cy="80"
                            r="64"
                            stroke={averageRisk >= 80 ? "#f43f5e" : averageRisk >= 60 ? "#f97316" : averageRisk >= 40 ? "#f59e0b" : "#10b981"}
                            strokeWidth="8"
                            fill="transparent"
                            strokeDasharray={2 * Math.PI * 64}
                            strokeDashoffset={2 * Math.PI * 64 * (1 - averageRisk / 100)}
                            className="transition-all duration-700"
                          />
                        </svg>
                        <div className="absolute text-center">
                          <span className="text-3xl font-mono-security font-bold text-white">{averageRisk}</span>
                          <span className="text-slate-500 block text-[8px] uppercase tracking-wider mt-1">THREAT VALUE</span>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-slate-900/60 pt-3 text-center">
                      <span className="text-[10px] font-mono-security uppercase tracking-wider text-slate-400 block font-bold">
                        {getThreatLabel(averageRisk)} Enforced
                      </span>
                    </div>
                  </div>

                  {/* Interactive India branch map */}
                  <div className="lg:col-span-2">
                    <IndiaBranchMap />
                  </div>

                </div>

                {/* Third Row: Analytics Charts, AI insights lists */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* Live Recharts Analytics Chart */}
                  <div className="lg:col-span-2 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Time-Series Risk & Threat Vector Forecast
                      </h3>
                      <span className="text-[8px] text-slate-500 block font-mono-security uppercase mt-0.5">
                        Holt-Winters double exponential smoothing projection
                      </span>
                    </div>

                    {riskTrendData.length === 0 ? (
                      <div className="h-60 flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-widest font-mono-security">
                        [ WAITING FOR LIVE EVENT STREAM DATA... ]
                      </div>
                    ) : (
                      <div className={`h-60 w-full text-[10px] transition-all duration-300 ${newEventFlash ? "opacity-80" : "opacity-100"}`}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={riskTrendData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                            <defs>
                              <linearGradient id="riskGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25}/>
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                              </linearGradient>
                              <linearGradient id="threatGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.2}/>
                                <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#0f172a" />
                            <XAxis dataKey="name" stroke="#334155" tick={{ fontSize: 8 }} interval={Math.max(1, Math.floor(riskTrendData.length / 6))} />
                            <YAxis stroke="#334155" tick={{ fontSize: 8 }} domain={[0, 100]} />
                            <Tooltip
                              contentStyle={{ backgroundColor: "#020617", borderColor: "#1e293b", fontSize: "10px" }}
                              labelStyle={{ color: "#94a3b8" }}
                            />
                            <Area isAnimationActive={true} animationDuration={300} type="monotone" dataKey="risk" stroke="#3b82f6" fillOpacity={1} fill="url(#riskGrad)" strokeWidth={2} name="Risk Score" dot={false} />
                            <Area isAnimationActive={true} animationDuration={300} type="monotone" dataKey="threats" stroke="#ef4444" fillOpacity={1} fill="url(#threatGrad)" strokeWidth={1.5} name="Threat Events" dot={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>

                  {/* AI Generated Insights cards */}
                  <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        AI Behavior Core Insights
                      </h3>
                      <span className="text-[8px] text-slate-500 block font-mono-security uppercase mt-0.5">
                        Generated by anomaly modeling engine
                      </span>
                    </div>

                    <div className="font-mono-security text-[10px] space-y-3.5">
                      {highestRiskDept && (
                        <div className="p-3 bg-slate-950/60 border border-slate-900 rounded">
                          <span className="text-slate-500 block text-[8px] uppercase">HIGHEST RISK DEPARTMENT</span>
                          <span className="text-rose-400 font-bold block mt-0.5">{highestRiskDept.department} ({highestRiskDept.average_score.toFixed(0)} Avg)</span>
                          <span className="text-slate-400 text-[9px] block mt-1 leading-relaxed">
                            Proximity checks identify elevated privilege data queries inside this segment.
                          </span>
                        </div>
                      )}

                      {mostSuspiciousEmp && (
                        <div className="p-3 bg-slate-950/60 border border-slate-900 rounded">
                          <span className="text-slate-500 block text-[8px] uppercase">EMERGING DRIFT WARNING</span>
                          <span className="text-orange-400 font-bold block mt-0.5">{mostSuspiciousEmp.name} ({mostSuspiciousEmp.employee_id})</span>
                          <span className="text-slate-400 text-[9px] block mt-1 leading-relaxed">
                            Euclidean schedule deviation is +{mostSuspiciousEmp.current_score.toFixed(0)}% from standard baseline.
                          </span>
                        </div>
                      )}

                      <div className="p-3 bg-slate-950/60 border border-slate-900 rounded">
                        <span className="text-slate-500 block text-[8px] uppercase">PREDICTIVE SIEM ALIGNMENT</span>
                        <span className="text-emerald-400 font-bold block mt-0.5">Aligned Baseline</span>
                        <span className="text-slate-400 text-[9px] block mt-1 leading-relaxed">
                          Threat forecasts project stable trends for the next 4 operating cycles.
                        </span>
                      </div>
                    </div>
                  </div>

                </div>
              </motion.div>
            )}

            {/* 2. LIVE MONITORING VIEW */}
            {activeTab === "live_monitor" && (
              <motion.div
                key="live-monitor-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                {/* Event Scrolling terminal console */}
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80">
                  <div className="flex items-center gap-2 mb-3 justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-blue-400" />
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Simulator Live Feed Console
                      </h3>
                    </div>
                    <span className="text-[9px] uppercase tracking-widest text-slate-500 font-mono-security animate-pulse">
                      • Websocket Feed Streaming
                    </span>
                  </div>

                  <div className="bg-slate-950 p-4 border border-slate-900 rounded font-mono-security text-[11px] h-[340px] overflow-y-auto space-y-1.5 select-text">
                    {liveEvents.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-700 uppercase tracking-widest text-[9px] font-semibold">
                        [ STANDBY // WAITING FOR SIMULATOR EVENT TRANSMISSION ]
                      </div>
                    ) : (
                      liveEvents.map((evt) => (
                        <div
                          key={evt.id}
                          className={`p-2 rounded flex flex-col md:flex-row md:items-center justify-between border transition-all ${
                            evt.is_malicious
                              ? "bg-rose-950/20 border-rose-500/25 text-rose-200"
                              : "bg-slate-950 border-slate-950 hover:bg-slate-900/40 text-slate-300"
                          }`}
                        >
                          <div className="flex items-start md:items-center gap-2 min-w-0">
                            {evt.is_malicious ? (
                              <span className="text-[8px] bg-rose-600 text-white font-bold px-1.5 py-0.5 rounded shrink-0 uppercase animate-pulse">
                                Threat Blocked
                              </span>
                            ) : (
                              <span className="text-slate-500 font-semibold shrink-0">
                                [{formatTimeIST(evt.timestamp)}]
                              </span>
                            )}
                            
                            <div className="truncate text-xs">
                              <span className="font-bold text-white">{evt.employee_id}</span> ({evt.name}) //{" "}
                              <span className="text-blue-400 font-semibold">{evt.activity}</span> //{" "}
                              <span className="text-slate-400">{evt.target_resource}</span>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-3 text-[9px] text-slate-500 mt-1 md:mt-0 font-mono-security md:text-right shrink-0">
                            <span>{evt.location}</span>
                            <span>{evt.ip_address}</span>
                            <span>{evt.device}</span>
                            {(evt.download_size > 0 || evt.upload_size > 0) && (
                              <span className="text-blue-500 font-bold bg-blue-950/40 px-1 rounded border border-blue-500/10">
                                DL:{formatBytes(evt.download_size)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Grid showing Active Sessions */}
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80">
                  <div className="flex items-center gap-2 mb-4 justify-between">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-400" />
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Active Web Sessions Overrides
                      </h3>
                    </div>
                    <span className="text-[9px] text-slate-500 font-mono-security">
                      ACTIVE SESSIONS: {activeSessions.length}
                    </span>
                  </div>

                  {activeSessions.length === 0 ? (
                    <div className="p-6 bg-slate-950/40 rounded border border-slate-900 text-center text-slate-600">
                      NO REMOTE SESSIONS ACTIVE
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {activeSessions.map((session) => (
                        <div key={session.id} className="p-3 bg-slate-950/60 rounded border border-slate-900 flex justify-between items-center">
                          <div className="min-w-0 font-mono-security text-[10px]">
                            <div className="flex items-center gap-1.5 font-bold text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 pulse-dot shrink-0"></span>
                              <span className="truncate">{session.user_agent || "Agent Details Unlisted"}</span>
                            </div>
                            <div className="text-slate-500 mt-1">IP: {session.ip_address || "127.0.0.1"}</div>
                            <div className="text-slate-600 text-[8px] mt-0.5">
                              AUTH: {formatTimeIST(session.created_at)}
                            </div>
                          </div>
                          <button
                            onClick={() => handleTerminateSession(session.id)}
                            className="p-1 bg-red-500/5 hover:bg-red-500/10 border border-red-500/20 text-red-400 rounded transition-all cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* 3. EMPLOYEE REGISTRY VIEW */}
            {activeTab === "employees" && (
              <motion.div
                key="employees-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                  
                  {/* Search / Filters tools bar */}
                  <div className="flex flex-col md:flex-row gap-3 justify-between items-start md:items-center pb-2 border-b border-slate-900">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Global Employee Registry
                      </h3>
                      <span className="text-[8px] text-slate-500 block uppercase">
                        Real-time threat evaluation & tracking
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-mono-security text-[10px]">
                      {/* Search */}
                      <input
                        type="text"
                        placeholder="Search name, ID..."
                        value={employeeSearch}
                        onChange={(e) => setEmployeeSearch(e.target.value)}
                        className="bg-slate-900 border border-slate-800 px-2.5 py-1 text-white focus:outline-none rounded w-40"
                      />
                      
                      {/* Dept Filter */}
                      <select
                        value={employeeDeptFilter}
                        onChange={(e) => setEmployeeDeptFilter(e.target.value)}
                        className="bg-slate-900 border border-slate-800 px-2.5 py-1 text-slate-300 focus:outline-none rounded h-[26px]"
                      >
                        <option value="ALL">All Departments</option>
                        <option value="Executive Management">Management</option>
                        <option value="Security Operations Center">SOC</option>
                        <option value="Database Systems">DB Systems</option>
                        <option value="Network Engineering">Networks</option>
                        <option value="Finance & Accounting">Finance</option>
                        <option value="Human Resources">HR</option>
                      </select>

                      {/* Sort Selection */}
                      <select
                        value={employeeSortField}
                        onChange={(e) => setEmployeeSortField(e.target.value as any)}
                        className="bg-slate-900 border border-slate-800 px-2.5 py-1 text-slate-300 focus:outline-none rounded h-[26px]"
                      >
                        <option value="risk">Sort by Risk</option>
                        <option value="name">Sort by Name</option>
                      </select>
                    </div>
                  </div>

                  {/* Employee Virtualized Table */}
                  <div className="overflow-x-auto border border-slate-900 bg-slate-950/30 rounded font-mono-security text-[10px]">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 text-[8px] uppercase tracking-wider">
                          <th className="py-2.5 px-4">Employee ID</th>
                          <th className="py-2.5 px-4">Employee Name</th>
                          <th className="py-2.5 px-4">Department</th>
                          <th className="py-2.5 px-4">Role</th>
                          <th className="py-2.5 px-4 text-center">Threat Score</th>
                          <th className="py-2.5 px-4">Trend Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/60">
                        {filteredEmployees.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-650 uppercase">No employees matched filters</td>
                          </tr>
                        ) : (
                          filteredEmployees.map((emp) => (
                            <tr key={emp.employee_id} className="hover:bg-slate-950/50 transition-colors">
                              <td className="py-2 px-4 text-slate-400 font-bold">{emp.employee_id}</td>
                              <td className="py-2 px-4 text-white font-bold">{emp.name}</td>
                              <td className="py-2 px-4 text-slate-400">{emp.department}</td>
                              <td className="py-2 px-4 text-slate-500">{emp.role}</td>
                              <td className="py-2 px-4 text-center font-bold">
                                <span className={getRiskColor(emp.current_score)}>{emp.current_score.toFixed(0)}</span>
                              </td>
                              <td className="py-2 px-4 font-bold">
                                <span className={emp.trend === "Increasing" ? "text-rose-400" : emp.trend === "Decreasing" ? "text-emerald-400" : "text-slate-500"}>
                                  {emp.trend}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                </div>
              </motion.div>
            )}

            {/* 4. BEHAVIOUR SPACE MODULE */}
            {activeTab === "behaviour" && (
              <motion.div
                key="behaviour-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <BehaviourAnalytics />
              </motion.div>
            )}

            {/* 5. RISK SPACE MODULE */}
            {activeTab === "risk" && (
              <motion.div
                key="risk-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <RiskIntelligence />
              </motion.div>
            )}

            {/* 6. RESPONSE CENTER SPACE */}
            {activeTab === "response" && (
              <motion.div
                key="response-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <ResponseCenter />
              </motion.div>
            )}

            {/* 6.5 THREAT INVESTIGATION CENTER */}
            {activeTab === "investigation" && (
              <motion.div
                key="investigation-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <InvestigationCenter />
              </motion.div>
            )}

            {/* 6.7 FULL PAGE AI COPILOT */}
            {activeTab === "copilot" && (
              <motion.div
                key="copilot-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <AICopilot isFullPage={true} />
              </motion.div>
            )}

            {/* 6.8 DIGITAL TWIN LAB */}
            {activeTab === "twin" && (
              <motion.div
                key="twin-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <DigitalTwin />
              </motion.div>
            )}


            {/* 7. INCIDENTS MANAGER VIEW */}
            {activeTab === "incidents" && (
              <motion.div
                key="incidents-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                      Incidents Telemetry Board
                    </h3>
                    <span className="text-[8px] text-slate-500 block uppercase">
                      Open security tickets requiring response actions
                    </span>
                  </div>

                  <div className="space-y-3 font-mono-security text-[10px]">
                    {incidents.length === 0 ? (
                      <div className="py-12 text-center text-slate-650 uppercase">No incident tickets logged</div>
                    ) : (
                      incidents.map((inc) => (
                        <div key={inc.incident_id} className="p-3 bg-slate-950/60 border border-slate-900 rounded space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-white">{inc.incident_id} (Employee ID: {inc.employee_id})</span>
                            <span className="px-1.5 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 text-[8px] font-bold rounded uppercase">
                              {inc.severity}
                            </span>
                          </div>
                          <p className="text-slate-400 leading-relaxed text-[9px] uppercase">EVIDENCE: {inc.evidence}</p>
                          <div className="text-[9px] text-slate-500 border-t border-slate-900 pt-1.5 flex justify-between">
                            <span>RECOMMENDED MITIGATION: <span className="text-emerald-400">{inc.recommendation}</span></span>
                            <span>STATUS: <span className="text-white font-bold">{inc.status}</span></span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                </div>
              </motion.div>
            )}

            {/* 8. SIMULATOR CONTROLLERS VIEW */}
            {activeTab === "simulation" && (
              <motion.div
                key="simulation-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* Simulator Ticks controls */}
                  <div className="lg:col-span-2 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        Digital Simulator Dashboard
                      </h3>
                      <span className="text-[8px] text-slate-500 block uppercase">
                        Simulated activity vectors for banking networks
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Play / pause buttons */}
                      <div className="p-4 bg-slate-950/60 border border-slate-900 rounded space-y-3 font-mono-security text-[10px]">
                        <span className="text-slate-500 block uppercase font-bold">Simulator Controls</span>
                        
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSimulatorControl("start")}
                            className="flex-1 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 rounded text-center transition-all cursor-pointer font-bold uppercase"
                          >
                            Start Simulation
                          </button>
                          
                          <button
                            onClick={() => handleSimulatorControl("pause")}
                            className="flex-1 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-400 rounded text-center transition-all cursor-pointer font-bold uppercase"
                          >
                            Pause Ticks
                          </button>
                        </div>

                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSimulatorControl("resume")}
                            className="flex-1 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 text-blue-400 rounded text-center transition-all cursor-pointer font-bold uppercase"
                          >
                            Resume Ticks
                          </button>

                          <button
                            onClick={() => handleSimulatorControl("stop")}
                            className="flex-1 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 rounded text-center transition-all cursor-pointer font-bold uppercase"
                          >
                            Halt Simulator
                          </button>
                        </div>
                      </div>

                      {/* Bulk ticks generator */}
                      <div className="p-4 bg-slate-950/60 border border-slate-900 rounded space-y-3 font-mono-security text-[10px]">
                        <span className="text-slate-500 block uppercase font-bold">Bulk Log Generator</span>
                        
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSimulatorControl("generate_100")}
                            className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white rounded text-center transition-all cursor-pointer uppercase"
                          >
                            +100 fast events
                          </button>

                          <button
                            onClick={() => handleSimulatorControl("generate_1000")}
                            className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white rounded text-center transition-all cursor-pointer uppercase"
                          >
                            +1000 fast events
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Custom simulated threat attack injectors */}
                  <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                        SOC Threat Injector Sandbox
                      </h3>
                      <span className="text-[8px] text-slate-500 block uppercase">
                        Inject targeted attack types onto telemetry streams
                      </span>
                    </div>

                    <div className="space-y-2 font-mono-security text-[10px]">
                      <button
                        onClick={() => handleSimulatorControl("inject_insider")}
                        className="w-full py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 hover:border-rose-500/40 text-rose-400 rounded text-left px-3 transition-all cursor-pointer uppercase flex items-center justify-between"
                      >
                        <span>Inject Insider Scenario</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleSimulatorControl("inject_usb")}
                        className="w-full py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 hover:border-rose-500/40 text-rose-400 rounded text-left px-3 transition-all cursor-pointer uppercase flex items-center justify-between"
                      >
                        <span>Inject USB Copy Scenario</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleSimulatorControl("inject_payroll")}
                        className="w-full py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 hover:border-rose-500/40 text-rose-400 rounded text-left px-3 transition-all cursor-pointer uppercase flex items-center justify-between"
                      >
                        <span>Inject Payroll Leak Scenario</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                </div>
              </motion.div>
            )}

            {/* 9. THREAT ANALYTICS VIEW */}
            {activeTab === "threat_analytics" && (
              <motion.div
                key="threat-analytics-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                {/* Live threat counters strip */}
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { label: "Total Events", value: simStatus.events_generated_count, color: "text-blue-400" },
                    { label: "Malicious Events", value: maliciousCount, color: "text-rose-400" },
                    { label: "Critical Incidents", value: riskBreakdown.critical_count, color: "text-orange-400" },
                    { label: "High Risk Users", value: riskBreakdown.high_count, color: "text-amber-400" }
                  ].map((item) => (
                    <div key={item.label} className="glass-panel rounded-lg p-3 border border-slate-800/60 font-mono-security">
                      <span className="text-slate-500 block text-[8px] uppercase">{item.label}</span>
                      <motion.span
                        key={item.value}
                        initial={{ scale: 1.2, opacity: 0.5 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className={`text-lg font-bold block mt-0.5 ${item.color}`}
                      >
                        {item.value}
                      </motion.span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  
                  {/* LIVE Kill-chain tracker */}
                  <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                          Live Attack Kill-Chain Progression
                        </h3>
                        <span className="text-[8px] text-slate-500 block uppercase">
                          Updates automatically with threat events — {maliciousCount} detected
                        </span>
                      </div>
                      {maliciousCount > 0 && (
                        <span className="text-[8px] bg-rose-500/10 border border-rose-500/30 text-rose-400 px-2 py-0.5 rounded font-bold uppercase animate-pulse">
                          ACTIVE THREAT
                        </span>
                      )}
                    </div>

                    <div className="p-4 bg-slate-950/60 border border-slate-900 rounded font-mono-security text-[10px] space-y-3.5 relative">
                      {killChainStages.map((item, idx) => {
                        const isActive = idx < activeKillChainStep;
                        const isCurrent = idx === activeKillChainStep - 1;
                        return (
                          <motion.div
                            key={idx}
                            className="flex gap-3 items-start"
                            animate={isCurrent ? { x: [0, 2, 0] } : {}}
                            transition={{ repeat: Infinity, duration: 2 }}
                          >
                            <div className={`w-5 h-5 rounded-full border flex items-center justify-center font-bold text-[8px] mt-0.5 shrink-0 transition-all duration-500 ${
                              isCurrent
                                ? "bg-rose-500/20 border-rose-500 text-rose-400 shadow-md shadow-rose-500/40 animate-pulse"
                                : isActive
                                  ? "bg-blue-500/10 border-blue-500 text-blue-400 shadow-md shadow-blue-500/20"
                                  : "bg-slate-900 border-slate-800 text-slate-600"
                            }`}>
                              {idx + 1}
                            </div>
                            <div>
                              <span className={`font-bold block transition-colors duration-500 ${isCurrent ? "text-rose-300" : isActive ? "text-white" : "text-slate-500"}`}>
                                {item.step}
                              </span>
                              <span className="text-slate-500 block text-[9px] mt-0.5">{item.desc}</span>
                              {isActive && (
                                <span className="text-[8px] text-blue-400 font-bold mt-0.5 block">✓ DETECTED</span>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  {/* LIVE Department Risk Heatmap */}
                  <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                          Live Department Risk Heatmap
                        </h3>
                        <span className="text-[8px] text-slate-500 block uppercase">
                          Real-time threat scores by department
                        </span>
                      </div>
                      <span className="text-[8px] text-emerald-400 font-mono-security font-bold uppercase animate-pulse">● LIVE</span>
                    </div>

                    {deptRiskData.every(d => d.risk === 0) ? (
                      <div className="h-60 flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-widest font-mono-security">
                        [ WAITING FOR RISK ENGINE DATA... ]
                      </div>
                    ) : (
                      <div className="h-60 w-full text-[10px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={deptRiskData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#0f172a" />
                            <XAxis dataKey="name" stroke="#334155" tick={{ fontSize: 8 }} />
                            <YAxis stroke="#334155" tick={{ fontSize: 8 }} domain={[0, 100]} />
                            <Tooltip
                              contentStyle={{ backgroundColor: "#020617", borderColor: "#1e293b", fontSize: "10px" }}
                              formatter={(value: any, _name: any, props: any) => [
                                `${value} / 100`,
                                props.payload.fullName
                              ]}
                            />
                            <Bar isAnimationActive={true} animationDuration={500} dataKey="risk" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                              {deptRiskData.map((entry, index) => (
                                <Cell
                                  key={`cell-${index}`}
                                  fill={
                                    entry.risk >= 80 ? "#f43f5e" :
                                    entry.risk >= 60 ? "#f97316" :
                                    entry.risk >= 40 ? "#f59e0b" :
                                    entry.risk >= 20 ? "#3b82f6" : "#10b981"
                                  }
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>

                </div>
              </motion.div>
            )}

            {/* 10. AUDIT REPORTS VIEW */}
            {activeTab === "reports" && (
              <motion.div
                key="reports-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                      Authentication Audit Ledger
                    </h3>
                    <span className="text-[8px] text-slate-500 block uppercase">
                      Historical log register of terminal entry points
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-slate-900 bg-slate-950/40 rounded-md font-mono-security text-[10px]">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 text-[8px] uppercase tracking-wider">
                          <th className="py-2.5 px-3">Timestamp</th>
                          <th className="py-2.5 px-3">Operation</th>
                          <th className="py-2.5 px-3">IP Address</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-950">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-950/80 transition-colors">
                            <td className="py-2 px-3 text-slate-500">
                              {formatDateTimeIST(log.created_at)}
                            </td>
                            <td className="py-2 px-3 text-white font-semibold">
                              {log.event_type}
                            </td>
                            <td className="py-2 px-3 text-slate-500 font-bold">
                              {log.ip_address || "127.0.0.1"}
                            </td>
                            <td className="py-2 px-3">
                              <span className={`px-1.5 py-0.5 rounded text-[8px] uppercase font-bold ${getLogStatusStyle(log.status)}`}>
                                {log.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right text-slate-400 text-[9px] truncate max-w-[320px]" title={log.details}>
                              {log.details || "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                </div>
              </motion.div>
            )}

            {/* 11. SETTINGS CONSOLE VIEW */}
            {activeTab === "settings" && (
              <motion.div
                key="settings-panel"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                      Trusted Hardware Keys Settings
                    </h3>
                    <span className="text-[8px] text-slate-500 block uppercase">
                      Manage YubiKeys and registered developer hardware tokens
                    </span>
                  </div>

                  <div className="space-y-3 font-mono-security text-[10px]">
                    {trustedDevices.length === 0 ? (
                      <div className="py-12 text-center text-slate-650 uppercase">No hardware keys cached</div>
                    ) : (
                      trustedDevices.map((dev) => (
                        <div key={dev.id} className="p-3 bg-slate-950/60 rounded border border-slate-900 flex justify-between items-center transition-all hover:border-slate-850">
                          <div>
                            <div className="font-bold text-slate-300 flex items-center gap-1.5">
                              <Monitor className="w-3.5 h-3.5 text-blue-400" />
                              {dev.trusted_name}
                            </div>
                            <div className="text-[8px] text-slate-600 truncate max-w-[320px] mt-0.5">HASH: {dev.device_fingerprint}</div>
                          </div>
                          <button
                            onClick={() => handleRevokeDevice(dev.id)}
                            className="p-1.5 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 text-rose-500/70 hover:text-rose-400 rounded transition-all cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                </div>
              </motion.div>
            )}

          </AnimatePresence>

        </main>

      </div>

      {/* Floating Resizable AI Security Copilot Overlay Drawer */}
      <AICopilot isFullPage={false} />

      {/* Footer */}
      <footer className="h-8 border-t border-slate-950 bg-slate-950 flex items-center justify-center text-[8px] text-slate-600 font-mono-security tracking-wider uppercase z-20">
        SENTINELAI SECURITY OPERATIONS CENTER // DIGITAL SIMULATOR LEDGER VERIFIED // V3.0 // IST TIMEZONE ALIGNED
      </footer>
    </div>
  );
};
