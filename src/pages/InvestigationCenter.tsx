import React, { useEffect, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search, ChevronRight, Shield, ShieldOff,
  User, Users, Monitor, Globe, Clock, AlertTriangle, AlertOctagon, Activity,
  Database, Download, Upload, Lock, Eye, Brain,
  FileText, MessageSquare, Plus, Play, Pause, SkipBack, SkipForward,
  TrendingUp, TrendingDown, Minus, MapPin, GitBranch,
  CheckCircle, RefreshCw, Send, Fingerprint,
  HardDrive, Network, Key
} from "lucide-react";
import { api } from "../utils/api";
import { formatDateTimeIST, formatTimeIST, formatDateIST } from "../utils/dateHelper";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine
} from "recharts";

// ─── Types ────────────────────────────────────────────────────────────────────

interface InvEmployee {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  branch: string;
  current_score: number;
  trend: string;
  incident_count: number;
  malicious_event_count: number;
  restriction_status: string;
  preferred_device: string;
  office_location: string;
}

interface EmployeeProfile {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  branch: string;
  branch_code: string;
  office_location: string;
  working_hours: string;
  preferred_device: string;
  trusted_device: string;
  restriction_status: string;
  incident_count: number;
  risk: { current_score: number; trend: string; last_calculated: string | null };
  contributors: Record<string, number>;
  behaviour_fingerprint: { stability: number; drift: number; last_updated: string | null };
  devices: Array<{ device_name: string; os: string; browser: string; ip_address: string; is_trusted: boolean; fingerprint: string }>;
  latest_session: { timestamp: string | null; activity: string | null; location: string | null; ip_address: string | null; device: string | null; session_id: string | null };
}

interface EmpEvent {
  id: number;
  timestamp: string;
  activity: string;
  target_resource: string;
  device: string;
  os: string;
  browser: string;
  location: string;
  ip_address: string;
  download_size: number;
  upload_size: number;
  session_id: string;
  is_malicious: boolean;
}

interface RiskPoint {
  timestamp: string;
  score: number;
  activity: string;
  reasons: string;
}

interface LocationEntry {
  location: string;
  ip_address: string;
  last_seen: string;
  count: number;
}

interface DeviceEntry {
  device: string;
  os: string;
  browser: string;
  last_ip: string;
  last_seen: string;
  count: number;
}

interface InvCase {
  case_id: string;
  id: number;
  employee_id: string;
  title: string;
  analyst: string;
  priority: string;
  status: string;
  tags: string;
  created_at: string;
  comment_count: number;
  evidence_count: number;
}

interface CaseComment {
  id: number;
  analyst_name: string;
  message: string;
  created_at: string;
}

// ─── Helper Utilities ─────────────────────────────────────────────────────────

const getRiskColor = (score: number) => {
  if (score >= 80) return "text-rose-400";
  if (score >= 60) return "text-orange-400";
  if (score >= 40) return "text-amber-400";
  if (score >= 20) return "text-yellow-400";
  return "text-emerald-400";
};

const getRiskBg = (score: number) => {
  if (score >= 80) return "bg-rose-500/10 border-rose-500/30";
  if (score >= 60) return "bg-orange-500/10 border-orange-500/30";
  if (score >= 40) return "bg-amber-500/10 border-amber-500/30";
  if (score >= 20) return "bg-yellow-500/10 border-yellow-500/30";
  return "bg-emerald-500/10 border-emerald-500/30";
};

const getRiskLabel = (score: number) => {
  if (score >= 80) return "CRITICAL";
  if (score >= 60) return "HIGH";
  if (score >= 40) return "ELEVATED";
  if (score >= 20) return "MODERATE";
  return "SAFE";
};

const getStatusColor = (status: string) => {
  if (status === "Locked") return "text-rose-400";
  if (status === "Restricted") return "text-orange-400";
  if (status === "Paused") return "text-amber-400";
  return "text-emerald-400";
};

const getPriorityColor = (priority: string) => {
  if (priority === "Critical") return "text-rose-400 bg-rose-500/10 border-rose-500/30";
  if (priority === "High") return "text-orange-400 bg-orange-500/10 border-orange-500/30";
  if (priority === "Medium") return "text-amber-400 bg-amber-500/10 border-amber-500/30";
  return "text-blue-400 bg-blue-500/10 border-blue-500/30";
};

const formatBytes = (b: number) => {
  if (!b) return "0B";
  if (b > 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)}MB`;
  if (b > 1024) return `${(b / 1024).toFixed(1)}KB`;
  return `${b}B`;
};

const getActivityIcon = (activity: string) => {
  const a = activity.toLowerCase();
  if (a.includes("login") || a.includes("auth")) return <Key className="w-3.5 h-3.5" />;
  if (a.includes("database") || a.includes("db") || a.includes("query")) return <Database className="w-3.5 h-3.5" />;
  if (a.includes("download") || a.includes("export")) return <Download className="w-3.5 h-3.5" />;
  if (a.includes("upload") || a.includes("send")) return <Upload className="w-3.5 h-3.5" />;
  if (a.includes("usb") || a.includes("storage")) return <HardDrive className="w-3.5 h-3.5" />;
  if (a.includes("network") || a.includes("vpn")) return <Network className="w-3.5 h-3.5" />;
  if (a.includes("password") || a.includes("credential")) return <Key className="w-3.5 h-3.5" />;
  if (a.includes("logout") || a.includes("signout")) return <Lock className="w-3.5 h-3.5" />;
  return <Activity className="w-3.5 h-3.5" />;
};

// ─── Investigation Graph (SVG Node-Link) ─────────────────────────────────────

const InvestigationGraph: React.FC<{ profile: EmployeeProfile; events: EmpEvent[] }> = ({ profile, events }) => {
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const dbAccesses = [...new Set(events.filter(e => e.activity.toLowerCase().includes("database") || e.activity.toLowerCase().includes("query")).map(e => e.target_resource))].slice(0, 3);
  const largeDownloads = events.filter(e => e.download_size > 1024 * 100).slice(0, 2);
  const locations = [...new Set(events.map(e => e.location))].slice(0, 3);
  const maliciousCount = events.filter(e => e.is_malicious).length;

  const nodes = [
    { id: "employee", label: profile.name.split(" ")[0], sublabel: profile.role, x: 340, y: 110, color: profile.risk.current_score >= 60 ? "#f43f5e" : "#3b82f6", icon: "user" },
    { id: "device", label: (profile.preferred_device || "Device").split(" ")[0], sublabel: "Primary Device", x: 170, y: 200, color: "#8b5cf6", icon: "monitor" },
    { id: "network", label: "Network", sublabel: profile.latest_session.ip_address || "10.x.x.x", x: 510, y: 200, color: "#06b6d4", icon: "network" },
    ...dbAccesses.map((db, i) => ({ id: `db_${i}`, label: db.split(" ").slice(0, 2).join(" "), sublabel: "DB Access", x: 80 + i * 200, y: 320, color: "#f59e0b", icon: "database" })),
    ...largeDownloads.slice(0, 2).map((e, i) => ({ id: `file_${i}`, label: "Large File", sublabel: formatBytes(e.download_size), x: 220 + i * 240, y: 400, color: "#10b981", icon: "file" })),
    ...locations.slice(0, 2).map((loc, i) => ({ id: `loc_${i}`, label: loc.split(",")[0], sublabel: "Location", x: 480 + i * 100, y: 320, color: "#ec4899", icon: "map" })),
    ...(maliciousCount > 0 ? [{ id: "incident", label: `${maliciousCount} Threats`, sublabel: "Incidents", x: 340, y: 450, color: "#ef4444", icon: "alert" }] : []),
  ];

  const edges = [
    { from: "employee", to: "device" },
    { from: "employee", to: "network" },
    ...dbAccesses.map((_, i) => ({ from: "device", to: `db_${i}` })),
    ...largeDownloads.slice(0, 2).map((_, i) => ({ from: `db_0`, to: `file_${i}` })),
    ...locations.slice(0, 2).map((_, i) => ({ from: "network", to: `loc_${i}` })),
    ...(maliciousCount > 0 ? [{ from: "employee", to: "incident" }] : []),
  ];

  const getNodeById = (id: string) => nodes.find(n => n.id === id);

  return (
    <div className="relative w-full h-[500px] overflow-hidden rounded bg-slate-950/60 border border-slate-900">
      <div className="absolute top-3 left-3 font-mono-security text-[9px] text-slate-500 uppercase tracking-widest">
        Investigation Relationship Graph // {nodes.length} nodes · {edges.length} edges
      </div>
      <svg width="100%" height="100%" viewBox="0 0 680 500" className="absolute inset-0">
        <defs>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="coloredBlur" />
            <feMerge><feMergeNode in="coloredBlur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="#334155" />
          </marker>
        </defs>

        {/* Edges */}
        {edges.map((edge, i) => {
          const fromNode = getNodeById(edge.from);
          const toNode = getNodeById(edge.to);
          if (!fromNode || !toNode) return null;
          const isHighlighted = hoveredNode === edge.from || hoveredNode === edge.to;
          return (
            <line
              key={i}
              x1={fromNode.x} y1={fromNode.y}
              x2={toNode.x} y2={toNode.y}
              stroke={isHighlighted ? "#3b82f6" : "#1e293b"}
              strokeWidth={isHighlighted ? 1.5 : 1}
              strokeDasharray={isHighlighted ? "none" : "4 4"}
              markerEnd="url(#arrow)"
              className="transition-all duration-300"
            />
          );
        })}

        {/* Nodes */}
        {nodes.map((node) => {
          const isHovered = hoveredNode === node.id;
          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
              className="cursor-pointer"
            >
              <circle
                r={isHovered ? 28 : 24}
                fill={node.color + "20"}
                stroke={node.color}
                strokeWidth={isHovered ? 2 : 1}
                filter={isHovered ? "url(#glow)" : "none"}
                className="transition-all duration-200"
              />
              <circle r={isHovered ? 10 : 8} fill={node.color} className="transition-all duration-200" />
              <text
                y={36}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize={8}
                fontFamily="monospace"
                fontWeight="bold"
              >
                {node.label}
              </text>
              <text
                y={47}
                textAnchor="middle"
                fill="#64748b"
                fontSize={7}
                fontFamily="monospace"
              >
                {node.sublabel}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="absolute bottom-3 left-3 flex gap-3 font-mono-security text-[8px] text-slate-500 uppercase">
        {[
          { color: "#3b82f6", label: "Employee" },
          { color: "#8b5cf6", label: "Device" },
          { color: "#f59e0b", label: "Database" },
          { color: "#10b981", label: "Files" },
          { color: "#ec4899", label: "Location" },
          { color: "#ef4444", label: "Incidents" },
        ].map(l => (
          <div key={l.label} className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: l.color }} />
            {l.label}
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Session Replay ───────────────────────────────────────────────────────────

const SessionReplay: React.FC<{ events: EmpEvent[] }> = ({ events }) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sorted = [...events].reverse(); // oldest first for replay

  useEffect(() => {
    if (playing) {
      intervalRef.current = setInterval(() => {
        setCurrentIdx(prev => {
          if (prev >= sorted.length - 1) { setPlaying(false); return prev; }
          return prev + 1;
        });
      }, 800);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [playing, sorted.length]);

  const current = sorted[currentIdx];
  const progress = sorted.length > 1 ? (currentIdx / (sorted.length - 1)) * 100 : 0;

  if (!current) return (
    <div className="h-40 flex items-center justify-center text-slate-600 text-[9px] uppercase font-mono-security">
      No events available for replay
    </div>
  );

  return (
    <div className="space-y-4 font-mono-security">
      {/* Current event display */}
      <motion.div
        key={currentIdx}
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        className={`p-4 rounded border ${current.is_malicious ? "bg-rose-950/20 border-rose-500/30" : "bg-slate-950/60 border-slate-800"}`}
      >
        <div className="flex justify-between items-start mb-2">
          <div className="flex items-center gap-2">
            {current.is_malicious && (
              <span className="text-[7px] bg-rose-500 text-white px-1.5 py-0.5 rounded font-bold uppercase animate-pulse">THREAT</span>
            )}
            <span className="text-white font-bold text-xs">{current.activity}</span>
          </div>
          <span className="text-[8px] text-slate-500">{formatDateTimeIST(current.timestamp)}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[9px]">
          <div><span className="text-slate-500">Resource:</span> <span className="text-slate-300">{current.target_resource}</span></div>
          <div><span className="text-slate-500">Device:</span> <span className="text-slate-300">{current.device}</span></div>
          <div><span className="text-slate-500">Location:</span> <span className="text-slate-300">{current.location}</span></div>
          <div><span className="text-slate-500">IP:</span> <span className="text-blue-400 font-bold">{current.ip_address}</span></div>
          {current.download_size > 0 && <div><span className="text-slate-500">Download:</span> <span className="text-amber-400">{formatBytes(current.download_size)}</span></div>}
          <div><span className="text-slate-500">Session:</span> <span className="text-slate-500">{current.session_id}</span></div>
        </div>
      </motion.div>

      {/* Progress bar */}
      <div>
        <div className="flex justify-between text-[8px] text-slate-500 mb-1">
          <span>Event {currentIdx + 1} of {sorted.length}</span>
          <span>{formatTimeIST(current.timestamp)}</span>
        </div>
        <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-blue-500 rounded-full"
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
        <div className="flex gap-2 mt-2">
          <input
            type="range"
            min={0}
            max={sorted.length - 1}
            value={currentIdx}
            onChange={e => { setCurrentIdx(Number(e.target.value)); setPlaying(false); }}
            className="flex-1 accent-blue-500 h-1"
          />
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-3">
        <button onClick={() => { setCurrentIdx(0); setPlaying(false); }}
          className="p-2 rounded border border-slate-800 text-slate-500 hover:text-white hover:border-slate-600 transition-all cursor-pointer">
          <SkipBack className="w-4 h-4" />
        </button>
        <button onClick={() => setCurrentIdx(prev => Math.max(0, prev - 1))}
          className="p-2 rounded border border-slate-800 text-slate-500 hover:text-white hover:border-slate-600 transition-all cursor-pointer">
          <ChevronRight className="w-4 h-4 rotate-180" />
        </button>
        <button
          onClick={() => setPlaying(p => !p)}
          className={`p-2.5 rounded border transition-all cursor-pointer ${playing ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : "border-blue-500/30 bg-blue-500/10 text-blue-400"}`}
        >
          {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
        </button>
        <button onClick={() => setCurrentIdx(prev => Math.min(sorted.length - 1, prev + 1))}
          className="p-2 rounded border border-slate-800 text-slate-500 hover:text-white hover:border-slate-600 transition-all cursor-pointer">
          <ChevronRight className="w-4 h-4" />
        </button>
        <button onClick={() => { setCurrentIdx(sorted.length - 1); setPlaying(false); }}
          className="p-2 rounded border border-slate-800 text-slate-500 hover:text-white hover:border-slate-600 transition-all cursor-pointer">
          <SkipForward className="w-4 h-4" />
        </button>
      </div>

      {/* Mini timeline strip */}
      <div className="flex gap-0.5 h-6 items-end overflow-hidden rounded">
        {sorted.slice(Math.max(0, currentIdx - 30), currentIdx + 30).map((e, i) => (
          <div
            key={e.id}
            className={`flex-1 min-w-[2px] rounded-sm cursor-pointer transition-all ${
              e.is_malicious ? "bg-rose-500" : "bg-blue-500/40"
            } ${i === Math.min(30, currentIdx) ? "opacity-100 scale-y-125" : "opacity-50"}`}
            style={{ height: `${Math.max(20, (e.download_size / 2048) * 100)}%` }}
            onClick={() => { setCurrentIdx(Math.max(0, currentIdx - 30) + i); setPlaying(false); }}
          />
        ))}
      </div>
    </div>
  );
};

// ─── AI Investigation Panel ───────────────────────────────────────────────────

const AIPanel: React.FC<{
  profile: EmployeeProfile | null;
  events: EmpEvent[];
  onAction: (action: string, reason: string) => void;
  actionLoading: boolean;
}> = ({ profile, events, onAction, actionLoading }) => {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [aiExplain, setAiExplain] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (!profile) return;
    const fetchExplain = async () => {
      setAiLoading(true);
      try {
        const res = await api.get(`/api/copilot/explain/${profile.employee_id}`);
        setAiExplain(res.data);
      } catch (err) {
        console.error("Failed to fetch explanation", err);
      } finally {
        setAiLoading(false);
      }
    };
    fetchExplain();
  }, [profile?.employee_id]);

  if (!profile) return (
    <div className="h-full flex items-center justify-center text-center text-slate-600 font-mono-security text-[9px] uppercase p-6">
      <div>
        <Brain className="w-8 h-8 mx-auto mb-2 opacity-20" />
        Select an employee to activate<br />AI investigation assistant
      </div>
    </div>
  );

  const malCount = events.filter(e => e.is_malicious).length;
  const risk = profile.risk.current_score;
  const drift = profile.behaviour_fingerprint.drift || 0;

  const actions = [
    { id: "block", label: "Block Account", icon: Lock, color: "text-rose-400 border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20", reason: "Immediate account block due to investigation findings" },
    { id: "force_logout", label: "Force Logout", icon: ShieldOff, color: "text-orange-400 border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20", reason: "Force session termination" },
    { id: "restrict_download", label: "Restrict Downloads", icon: Download, color: "text-amber-400 border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20", reason: "Download restriction applied" },
    { id: "read_only", label: "Read-Only Mode", icon: Eye, color: "text-blue-400 border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20", reason: "Read-only restriction applied from investigation" },
    { id: "monitor", label: "Enhanced Monitor", icon: Activity, color: "text-purple-400 border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20", reason: "Elevated monitoring mode activated" },
    { id: "resume", label: "Clear Restrictions", icon: CheckCircle, color: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20", reason: "Restrictions cleared after investigation" },
  ];

  return (
    <div className="h-full overflow-y-auto space-y-4 pr-1 font-mono-security">

      {/* AI Header */}
      <div className="p-3 rounded border border-slate-800/60 bg-gradient-to-r from-blue-950/30 to-purple-950/20">
        <div className="flex items-center gap-2 mb-1">
          <Brain className="w-4 h-4 text-blue-400" />
          <span className="text-[9px] text-blue-400 uppercase font-bold tracking-wider">AI Investigation Engine</span>
          <span className="ml-auto text-[7px] text-slate-500">v2.1 Neural</span>
        </div>
        <div className="text-[8px] text-slate-400 uppercase">Analysing: <span className="text-white font-bold">{profile.name}</span></div>
      </div>

      {/* Risk summary */}
      <div className={`p-3 rounded border ${getRiskBg(risk)}`}>
        <div className="flex justify-between items-center mb-2">
          <span className="text-[8px] text-slate-500 uppercase">Threat Classification</span>
          <span className={`text-xs font-bold ${getRiskColor(risk)}`}>{getRiskLabel(risk)}</span>
        </div>
        <div className="flex items-end gap-2">
          <span className={`text-3xl font-bold ${getRiskColor(risk)}`}>{risk.toFixed(0)}</span>
          <span className="text-slate-500 text-[9px] mb-1">/100</span>
          {profile.risk.trend === "Increasing" && <TrendingUp className="w-4 h-4 text-rose-400 mb-1" />}
          {profile.risk.trend === "Decreasing" && <TrendingDown className="w-4 h-4 text-emerald-400 mb-1" />}
          {profile.risk.trend === "Stable" && <Minus className="w-4 h-4 text-slate-500 mb-1" />}
        </div>
        <div className="mt-2 flex gap-2 text-[8px]">
          <div className="flex-1 text-center">
            <div className="text-rose-400 font-bold">{malCount}</div>
            <div className="text-slate-500">Threats</div>
          </div>
          <div className="flex-1 text-center">
            <div className="text-amber-400 font-bold">{profile.incident_count}</div>
            <div className="text-slate-500">Incidents</div>
          </div>
          <div className="flex-1 text-center">
            <div className="text-blue-400 font-bold">{(drift * 100).toFixed(0)}%</div>
            <div className="text-slate-500">Drift</div>
          </div>
        </div>
      </div>

      {/* AI Explanations */}
      <div className="p-3 rounded border border-slate-800/60 bg-slate-950/60 space-y-2 min-h-[140px] flex flex-col justify-center">
        {aiLoading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-6 text-[8px] text-blue-500 text-glow-blue uppercase">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
            <span>AI DECRYPTING BEHAVIOURAL THREAT GRAPH...</span>
          </div>
        ) : aiExplain ? (
          <div className="space-y-2">
            <div className="text-[8px] text-slate-500 uppercase font-bold flex justify-between">
              <span>AI Evidence Briefing</span>
              <span className="text-blue-400 font-bold">Confidence: {aiExplain.confidence}</span>
            </div>
            <p className="text-[9px] text-slate-200 leading-normal uppercase border-l border-blue-500/40 pl-2 bg-blue-950/10 py-1">{aiExplain.summary}</p>
            <div className="text-[8px] text-slate-500 uppercase font-bold mt-2">Core Reasoning</div>
            <p className="text-[8.5px] text-slate-400 leading-relaxed uppercase">{aiExplain.reasoning}</p>
            
            <div className="mt-3 pt-2 border-t border-slate-900 grid grid-cols-2 gap-2 text-[8px]">
              <div className="text-center">
                <div className="font-bold text-rose-400 uppercase">{aiExplain.risk_impact}</div>
                <div className="text-slate-500">Risk Level</div>
              </div>
              <div className="text-center">
                <div className="text-purple-400 font-bold uppercase">{aiExplain.business_impact}</div>
                <div className="text-slate-500">Business Impact</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-4 text-slate-650 text-[8px] uppercase">
            Failed to load active AI explanation logs.
          </div>
        )}
      </div>

      {/* Risk Contributors */}
      {Object.keys(profile.contributors).length > 0 && (
        <div className="p-3 rounded border border-slate-800/60 bg-slate-950/60 space-y-2">
          <div className="text-[8px] text-slate-500 uppercase font-bold">Risk Vector Breakdown</div>
          {Object.entries(profile.contributors).map(([k, v]) => (
            <div key={k}>
              <div className="flex justify-between text-[8px] mb-0.5">
                <span className="text-slate-400 capitalize">{k.replace("_", " ")}</span>
                <span className={getRiskColor(v)}>{v.toFixed(0)}</span>
              </div>
              <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${v >= 60 ? "bg-rose-500" : v >= 40 ? "bg-amber-500" : "bg-blue-500"}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, v)}%` }}
                  transition={{ duration: 0.5 }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Response Actions */}
      <div className="p-3 rounded border border-slate-800/60 bg-slate-950/60 space-y-2">
        <div className="text-[8px] text-slate-500 uppercase font-bold mb-2">Immediate Response Actions</div>
        {actions.map(action => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              onClick={() => {
                setPendingAction(action.id);
                onAction(action.id, action.reason);
                setTimeout(() => setPendingAction(null), 2000);
              }}
              disabled={actionLoading}
              className={`w-full flex items-center justify-between px-3 py-2 rounded border text-[9px] font-bold uppercase transition-all cursor-pointer ${action.color} ${actionLoading && pendingAction === action.id ? "opacity-50" : ""}`}
            >
              <div className="flex items-center gap-2">
                <Icon className="w-3.5 h-3.5" />
                {action.label}
              </div>
              {pendingAction === action.id && actionLoading
                ? <span className="text-[7px] animate-pulse">EXECUTING...</span>
                : <ChevronRight className="w-3 h-3 opacity-50" />
              }
            </button>
          );
        })}
      </div>

      {/* Status indicator */}
      <div className={`p-3 rounded border ${profile.restriction_status === "Standard" ? "border-emerald-500/20 bg-emerald-950/10" : "border-rose-500/20 bg-rose-950/10"}`}>
        <div className="text-[8px] text-slate-500 uppercase mb-1">Current Zero Trust State</div>
        <div className={`text-sm font-bold ${getStatusColor(profile.restriction_status)}`}>
          {profile.restriction_status}
        </div>
      </div>
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const InvestigationCenter: React.FC = () => {
  const [employees, setEmployees] = useState<InvEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<"risk" | "name" | "incidents">("risk");
  const [selectedEmployee, setSelectedEmployee] = useState<InvEmployee | null>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "timeline" | "risk_chart" | "session_replay" | "devices" | "locations" | "graph" | "case">("profile");

  // Investigation workspace state
  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [events, setEvents] = useState<EmpEvent[]>([]);
  const [riskHistory, setRiskHistory] = useState<RiskPoint[]>([]);
  const [locationHistory, setLocationHistory] = useState<LocationEntry[]>([]);
  const [deviceHistory, setDeviceHistory] = useState<{ observed_devices: DeviceEntry[]; registered_devices: any[] }>({ observed_devices: [], registered_devices: [] });
  const [cases, setCases] = useState<InvCase[]>([]);
  const [comments, setComments] = useState<CaseComment[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Case creation state
  const [newCaseTitle, setNewCaseTitle] = useState("");
  const [newCasePriority, setNewCasePriority] = useState("Medium");
  const [newCaseDesc, setNewCaseDesc] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [newComment, setNewComment] = useState("");
  const [creatingCase, setCreatingCase] = useState(false);

  // Load employee list
  const loadEmployees = useCallback(async () => {
    try {
      const res = await api.get("/api/investigation/employees");
      setEmployees(res.data);
    } catch (err) {
      console.error("Failed to load investigation employees", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEmployees();
    const interval = setInterval(loadEmployees, 15000);
    return () => clearInterval(interval);
  }, [loadEmployees]);

  // Load full investigation profile
  const openInvestigation = async (emp: InvEmployee) => {
    setSelectedEmployee(emp);
    setProfileLoading(true);
    setActiveTab("profile");
    try {
      const [profRes, evtRes, riskRes, locRes, devRes, caseRes] = await Promise.all([
        api.get(`/api/investigation/employee/${emp.employee_id}`),
        api.get(`/api/investigation/employee/${emp.employee_id}/events?limit=200`),
        api.get(`/api/investigation/employee/${emp.employee_id}/risk-history?limit=100`),
        api.get(`/api/investigation/employee/${emp.employee_id}/location-history`),
        api.get(`/api/investigation/employee/${emp.employee_id}/device-history`),
        api.get(`/api/investigation/cases?employee_id=${emp.employee_id}`),
      ]);
      setProfile(profRes.data);
      setEvents(evtRes.data);
      setRiskHistory(riskRes.data);
      setLocationHistory(locRes.data);
      setDeviceHistory(devRes.data);
      setCases(caseRes.data);
    } catch (err) {
      console.error("Investigation load error:", err);
    } finally {
      setProfileLoading(false);
    }
  };

  // Execute action
  const handleAction = async (action: string, reason: string) => {
    if (!selectedEmployee) return;
    setActionLoading(true);
    try {
      await api.post(`/api/investigation/employee/${selectedEmployee.employee_id}/action`, { action, reason });
      setActionMsg(`Action "${action}" executed successfully`);
      setTimeout(() => setActionMsg(null), 3000);
      await openInvestigation(selectedEmployee);
    } catch (err) {
      setActionMsg("Action failed");
      setTimeout(() => setActionMsg(null), 3000);
    } finally {
      setActionLoading(false);
    }
  };

  // Create case
  const handleCreateCase = async () => {
    if (!selectedEmployee || !newCaseTitle.trim()) return;
    setCreatingCase(true);
    try {
      await api.post("/api/investigation/cases", {
        employee_id: selectedEmployee.employee_id,
        title: newCaseTitle,
        description: newCaseDesc,
        priority: newCasePriority,
        tags: selectedEmployee.department,
      });
      const res = await api.get(`/api/investigation/cases?employee_id=${selectedEmployee.employee_id}`);
      setCases(res.data);
      setNewCaseTitle("");
      setNewCaseDesc("");
    } catch (err) {
      console.error("Failed to create case", err);
    } finally {
      setCreatingCase(false);
    }
  };

  // Load comments for case
  const loadComments = async (caseId: string) => {
    setSelectedCaseId(caseId);
    const res = await api.get(`/api/investigation/cases/${caseId}/comments`);
    setComments(res.data);
  };

  // Add comment
  const handleAddComment = async () => {
    if (!selectedCaseId || !newComment.trim()) return;
    await api.post(`/api/investigation/cases/${selectedCaseId}/comments`, { message: newComment });
    setNewComment("");
    await loadComments(selectedCaseId);
  };

  // Update case status
  const handleCaseStatusUpdate = async (caseId: string, status: string) => {
    await api.patch(`/api/investigation/cases/${caseId}`, { status });
    if (selectedEmployee) {
      const res = await api.get(`/api/investigation/cases?employee_id=${selectedEmployee.employee_id}`);
      setCases(res.data);
    }
  };

  // Filtered employees
  const filteredEmployees = employees
    .filter(e => {
      const matchesSearch = e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.employee_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.department.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesDept = deptFilter === "ALL" || e.department === deptFilter;
      return matchesSearch && matchesDept;
    })
    .sort((a, b) => {
      if (sortBy === "risk") return b.current_score - a.current_score;
      if (sortBy === "incidents") return b.incident_count - a.incident_count;
      return a.name.localeCompare(b.name);
    });

  const departments = [...new Set(employees.map(e => e.department))].sort();

  const riskChartData = riskHistory.map(h => ({
    time: formatTimeIST(h.timestamp),
    score: h.score,
    activity: h.activity,
  }));

  // ── Tab list
  const workspaceTabs = [
    { id: "profile", label: "Profile", icon: User },
    { id: "risk_chart", label: "Risk Evo.", icon: TrendingUp },
    { id: "timeline", label: "Timeline", icon: Activity },
    { id: "session_replay", label: "Replay", icon: Play },
    { id: "devices", label: "Devices", icon: Monitor },
    { id: "locations", label: "Locations", icon: MapPin },
    { id: "graph", label: "Graph", icon: GitBranch },
    { id: "case", label: "Case Mgmt", icon: FileText },
  ];

  return (
    <div className="flex h-[calc(100vh-56px-32px)] overflow-hidden font-mono-security">

      {/* ─── LEFT: Employee List ─────────────────────────────────────────────── */}
      <aside className="w-72 shrink-0 border-r border-slate-900 bg-slate-950/70 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="p-3 border-b border-slate-900 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">Suspect Registry</h2>
            <button onClick={loadEmployees} className="text-slate-600 hover:text-slate-300 transition-colors cursor-pointer">
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>

          <div className="relative mb-2">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-600" />
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search employees..."
              className="w-full bg-slate-900/60 border border-slate-800 rounded pl-6 pr-2 py-1 text-[9px] text-white placeholder-slate-600 focus:outline-none focus:border-slate-600"
            />
          </div>

          <div className="flex gap-1.5">
            <select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              className="flex-1 bg-slate-900/60 border border-slate-800 rounded px-1.5 py-1 text-[8px] text-slate-400 focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {departments.map(d => <option key={d} value={d}>{d.split(" ")[0]}</option>)}
            </select>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="flex-1 bg-slate-900/60 border border-slate-800 rounded px-1.5 py-1 text-[8px] text-slate-400 focus:outline-none"
            >
              <option value="risk">Sort: Risk</option>
              <option value="incidents">Sort: Incidents</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        </div>

        {/* Employee list */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 text-center text-slate-600 text-[8px] uppercase animate-pulse">Loading registry...</div>
          ) : filteredEmployees.length === 0 ? (
            <div className="p-4 text-center text-slate-600 text-[8px] uppercase">No employees matched</div>
          ) : (
            filteredEmployees.map(emp => {
              const isSelected = selectedEmployee?.employee_id === emp.employee_id;
              return (
                <motion.button
                  key={emp.employee_id}
                  onClick={() => openInvestigation(emp)}
                  whileHover={{ x: 2 }}
                  className={`w-full text-left p-3 border-b border-slate-900/50 transition-all cursor-pointer ${
                    isSelected
                      ? "bg-blue-950/30 border-l-2 border-l-blue-500"
                      : "hover:bg-slate-900/30 border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="flex items-start justify-between mb-1">
                    <div className="min-w-0 flex-1">
                      <div className="text-[9px] text-white font-bold truncate">{emp.name}</div>
                      <div className="text-[7px] text-slate-500 truncate">{emp.role} · {emp.department.split(" ")[0]}</div>
                    </div>
                    <div className={`text-[9px] font-bold ml-2 shrink-0 ${getRiskColor(emp.current_score)}`}>
                      {emp.current_score.toFixed(0)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1">
                      <span className={`text-[6px] px-1 py-0.5 rounded border font-bold uppercase ${getRiskBg(emp.current_score)} ${getRiskColor(emp.current_score)}`}>
                        {getRiskLabel(emp.current_score)}
                      </span>
                      {emp.restriction_status !== "Standard" && (
                        <span className="text-[6px] px-1 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-400 font-bold uppercase">
                          {emp.restriction_status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[7px] text-slate-500">
                      <AlertOctagon className="w-2.5 h-2.5" />
                      {emp.incident_count}
                    </div>
                  </div>
                  {/* Risk bar */}
                  <div className="mt-1.5 h-0.5 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${emp.current_score >= 80 ? "bg-rose-500" : emp.current_score >= 60 ? "bg-orange-500" : emp.current_score >= 40 ? "bg-amber-500" : "bg-blue-500"}`}
                      style={{ width: `${emp.current_score}%` }}
                    />
                  </div>
                </motion.button>
              );
            })
          )}
        </div>

        {/* Footer stats */}
        <div className="p-2 border-t border-slate-900 grid grid-cols-3 gap-1 text-center shrink-0">
          {[
            { label: "Critical", count: employees.filter(e => e.current_score >= 80).length, color: "text-rose-400" },
            { label: "High", count: employees.filter(e => e.current_score >= 60 && e.current_score < 80).length, color: "text-orange-400" },
            { label: "Locked", count: employees.filter(e => e.restriction_status === "Locked").length, color: "text-amber-400" },
          ].map(s => (
            <div key={s.label} className="bg-slate-950/60 rounded p-1">
              <div className={`text-sm font-bold ${s.color}`}>{s.count}</div>
              <div className="text-[6px] text-slate-600 uppercase">{s.label}</div>
            </div>
          ))}
        </div>
      </aside>

      {/* ─── CENTER: Investigation Workspace ────────────────────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden bg-slate-950/30">
        {!selectedEmployee ? (
          <div className="flex-1 flex items-center justify-center text-center">
            <div className="text-slate-600">
              <Shield className="w-16 h-16 mx-auto mb-4 opacity-10" />
              <div className="text-sm font-bold text-slate-500 uppercase tracking-widest">Investigation Center</div>
              <div className="text-[9px] text-slate-600 mt-1 uppercase">Select an employee from the registry to begin investigation</div>
            </div>
          </div>
        ) : (
          <>
            {/* Employee banner */}
            <div className="shrink-0 px-4 py-3 border-b border-slate-900 bg-slate-950/60 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-[8px] font-bold ${getRiskBg(selectedEmployee.current_score)} ${getRiskColor(selectedEmployee.current_score)}`}>
                  {selectedEmployee.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <div className="text-white font-bold text-xs">{selectedEmployee.name}</div>
                  <div className="text-[8px] text-slate-500">{selectedEmployee.employee_id} · {selectedEmployee.role} · {selectedEmployee.department}</div>
                </div>
                <span className={`text-[7px] px-2 py-0.5 rounded border font-bold uppercase ${getRiskBg(selectedEmployee.current_score)} ${getRiskColor(selectedEmployee.current_score)}`}>
                  {getRiskLabel(selectedEmployee.current_score)} · {selectedEmployee.current_score.toFixed(0)}
                </span>
                {selectedEmployee.restriction_status !== "Standard" && (
                  <span className="text-[7px] px-2 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-400 font-bold uppercase animate-pulse">
                    ⚠ {selectedEmployee.restriction_status}
                  </span>
                )}
              </div>
              {actionMsg && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                  className="text-[8px] text-emerald-400 border border-emerald-500/20 bg-emerald-950/20 px-2 py-1 rounded"
                >
                  ✓ {actionMsg}
                </motion.div>
              )}
            </div>

            {/* Tabs */}
            <div className="shrink-0 flex border-b border-slate-900 overflow-x-auto">
              {workspaceTabs.map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center gap-1.5 px-3 py-2 text-[8px] uppercase font-bold whitespace-nowrap border-b-2 transition-all cursor-pointer shrink-0 ${
                      activeTab === tab.id
                        ? "text-blue-400 border-b-blue-500 bg-blue-950/10"
                        : "text-slate-500 border-b-transparent hover:text-slate-300"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Workspace Content */}
            <div className="flex-1 overflow-y-auto p-4">
              {profileLoading ? (
                <div className="h-full flex items-center justify-center text-slate-600 text-[9px] uppercase animate-pulse">
                  Loading investigation data...
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >

                    {/* ── PROFILE TAB ── */}
                    {activeTab === "profile" && profile && (
                      <div className="space-y-4">
                        {/* Identity grid */}
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                          {[
                            { label: "Employee ID", value: profile.employee_id, icon: <Fingerprint className="w-3 h-3" /> },
                            { label: "Role", value: profile.role, icon: <User className="w-3 h-3" /> },
                            { label: "Department", value: profile.department, icon: <Users className="w-3 h-3" /> },
                            { label: "Branch", value: profile.branch, icon: <Globe className="w-3 h-3" /> },
                            { label: "Office Location", value: profile.office_location, icon: <MapPin className="w-3 h-3" /> },
                            { label: "Working Hours", value: profile.working_hours, icon: <Clock className="w-3 h-3" /> },
                            { label: "Primary Device", value: profile.preferred_device, icon: <Monitor className="w-3 h-3" /> },
                            { label: "Zero Trust State", value: profile.restriction_status, icon: <Shield className="w-3 h-3" />, colored: true },
                            { label: "Open Incidents", value: String(profile.incident_count), icon: <AlertOctagon className="w-3 h-3" /> },
                          ].map(item => (
                            <div key={item.label} className="p-3 bg-slate-950/60 rounded border border-slate-900">
                              <div className="flex items-center gap-1.5 text-slate-500 text-[7px] uppercase mb-1">
                                {item.icon}
                                {item.label}
                              </div>
                              <div className={`text-[10px] font-bold truncate ${item.colored ? getStatusColor(item.value) : "text-white"}`}>
                                {item.value}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Current session */}
                        {profile.latest_session.timestamp && (
                          <div className="p-3 bg-slate-950/60 rounded border border-slate-800 space-y-2">
                            <div className="text-[8px] text-slate-500 uppercase font-bold">Latest Session</div>
                            <div className="grid grid-cols-3 gap-3 text-[9px]">
                              <div><span className="text-slate-500 block text-[7px] uppercase">Activity</span><span className="text-white font-bold">{profile.latest_session.activity}</span></div>
                              <div><span className="text-slate-500 block text-[7px] uppercase">Location</span><span className="text-white">{profile.latest_session.location}</span></div>
                              <div><span className="text-slate-500 block text-[7px] uppercase">IP Address</span><span className="text-blue-400 font-bold">{profile.latest_session.ip_address}</span></div>
                              <div><span className="text-slate-500 block text-[7px] uppercase">Device</span><span className="text-white">{profile.latest_session.device}</span></div>
                              <div><span className="text-slate-500 block text-[7px] uppercase">Session ID</span><span className="text-slate-400">{profile.latest_session.session_id}</span></div>
                              <div><span className="text-slate-500 block text-[7px] uppercase">Timestamp</span><span className="text-slate-300">{formatDateTimeIST(profile.latest_session.timestamp!)}</span></div>
                            </div>
                          </div>
                        )}

                        {/* Behaviour fingerprint */}
                        {profile.behaviour_fingerprint.stability !== undefined && (
                          <div className="p-3 bg-slate-950/60 rounded border border-slate-800">
                            <div className="text-[8px] text-slate-500 uppercase font-bold mb-2">Behaviour Fingerprint</div>
                            <div className="grid grid-cols-3 gap-3 text-[9px]">
                              <div>
                                <div className="text-slate-500 text-[7px] uppercase">Stability</div>
                                <div className={`font-bold ${profile.behaviour_fingerprint.stability > 0.7 ? "text-emerald-400" : "text-amber-400"}`}>
                                  {(profile.behaviour_fingerprint.stability * 100).toFixed(1)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-500 text-[7px] uppercase">Drift Score</div>
                                <div className={`font-bold ${profile.behaviour_fingerprint.drift > 0.4 ? "text-rose-400" : "text-slate-300"}`}>
                                  {(profile.behaviour_fingerprint.drift * 100).toFixed(1)}%
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-500 text-[7px] uppercase">Last Updated</div>
                                <div className="text-slate-400">{profile.behaviour_fingerprint.last_updated ? formatTimeIST(profile.behaviour_fingerprint.last_updated) : "N/A"}</div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── RISK CHART TAB ── */}
                    {activeTab === "risk_chart" && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-[9px] text-white font-bold uppercase tracking-wider">Risk Evolution Timeline</h3>
                            <p className="text-[7px] text-slate-500 uppercase">{riskChartData.length} data points · Live updates</p>
                          </div>
                          {profile && (
                            <div className={`text-sm font-bold ${getRiskColor(profile.risk.current_score)}`}>
                              Current: {profile.risk.current_score.toFixed(1)}
                            </div>
                          )}
                        </div>

                        {riskChartData.length === 0 ? (
                          <div className="h-60 flex items-center justify-center text-slate-600 text-[8px] uppercase">
                            No risk history yet — risk data will appear as events are processed
                          </div>
                        ) : (
                          <div className="h-72 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={riskChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <defs>
                                  <linearGradient id="riskGradInv" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                                  </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#0f172a" />
                                <XAxis dataKey="time" stroke="#334155" tick={{ fontSize: 7 }} interval="preserveStartEnd" />
                                <YAxis stroke="#334155" tick={{ fontSize: 7 }} domain={[0, 100]} />
                                <Tooltip
                                  contentStyle={{ backgroundColor: "#020617", borderColor: "#1e293b", fontSize: "9px" }}
                                  formatter={(v: any) => [`${v} / 100`, "Risk Score"]}
                                />
                                <ReferenceLine y={80} stroke="#f43f5e" strokeDasharray="3 3" label={{ value: "Critical", fill: "#f43f5e", fontSize: 8 }} />
                                <ReferenceLine y={60} stroke="#f97316" strokeDasharray="3 3" label={{ value: "High", fill: "#f97316", fontSize: 8 }} />
                                <Area
                                  isAnimationActive={true}
                                  type="monotone"
                                  dataKey="score"
                                  stroke="#ef4444"
                                  fill="url(#riskGradInv)"
                                  strokeWidth={2}
                                  dot={false}
                                />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>
                        )}

                        {/* Last few risk points detail */}
                        <div className="space-y-1">
                          {riskHistory.slice(-10).reverse().map((h, i) => (
                            <div key={i} className={`flex items-center justify-between p-2 rounded text-[8px] border ${h.score >= 80 ? "bg-rose-950/20 border-rose-500/20" : h.score >= 60 ? "bg-orange-950/20 border-orange-500/20" : "bg-slate-950/40 border-slate-900"}`}>
                              <span className="text-slate-400">{formatDateTimeIST(h.timestamp)}</span>
                              <span className="text-slate-300">{h.activity}</span>
                              <span className={`font-bold ${getRiskColor(h.score)}`}>{h.score.toFixed(1)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* ── EVENT TIMELINE TAB ── */}
                    {activeTab === "timeline" && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between mb-3">
                          <div className="text-[9px] text-white font-bold uppercase">Event Timeline · {events.length} events</div>
                          <div className="flex gap-2 text-[7px]">
                            <span className="text-rose-400">{events.filter(e => e.is_malicious).length} threats</span>
                            <span className="text-slate-500">·</span>
                            <span className="text-blue-400">{events.filter(e => !e.is_malicious).length} normal</span>
                          </div>
                        </div>
                        {events.map((evt) => (
                          <motion.div
                            key={evt.id}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            className={`p-2.5 rounded border flex items-start gap-3 text-[9px] group ${
                              evt.is_malicious
                                ? "bg-rose-950/15 border-rose-500/20"
                                : "bg-slate-950/40 border-slate-900/60 hover:border-slate-800"
                            }`}
                          >
                            <div className={`mt-0.5 shrink-0 ${evt.is_malicious ? "text-rose-400" : "text-slate-500"}`}>
                              {getActivityIcon(evt.activity)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-0.5">
                                {evt.is_malicious && (
                                  <span className="text-[6px] bg-rose-500 text-white px-1 py-0.5 rounded font-bold uppercase">THREAT</span>
                                )}
                                <span className="text-white font-bold">{evt.activity}</span>
                                <span className="text-slate-500 truncate">→ {evt.target_resource}</span>
                              </div>
                              <div className="flex flex-wrap gap-2 text-[7px] text-slate-500">
                                <span>{evt.location}</span>
                                <span className="text-blue-400">{evt.ip_address}</span>
                                <span>{evt.device}</span>
                                {evt.download_size > 0 && <span className="text-amber-400">DL:{formatBytes(evt.download_size)}</span>}
                              </div>
                            </div>
                            <div className="text-[7px] text-slate-600 shrink-0">{formatTimeIST(evt.timestamp)}</div>
                          </motion.div>
                        ))}
                      </div>
                    )}

                    {/* ── SESSION REPLAY TAB ── */}
                    {activeTab === "session_replay" && (
                      <div>
                        <div className="mb-4">
                          <div className="text-[9px] text-white font-bold uppercase mb-1">Session Activity Replay</div>
                          <div className="text-[7px] text-slate-500 uppercase">Step through {events.length} recorded events chronologically</div>
                        </div>
                        <SessionReplay events={events} />
                      </div>
                    )}

                    {/* ── DEVICES TAB ── */}
                    {activeTab === "devices" && (
                      <div className="space-y-4">
                        <div className="text-[9px] text-white font-bold uppercase">Device & Access History</div>

                        {/* Registered devices */}
                        <div>
                          <div className="text-[7px] text-slate-500 uppercase mb-2">Registered Devices</div>
                          <div className="space-y-2">
                            {deviceHistory.registered_devices.map((d, i) => (
                              <div key={i} className={`p-3 rounded border flex items-center justify-between ${d.is_trusted ? "border-emerald-500/20 bg-emerald-950/10" : "border-rose-500/20 bg-rose-950/10"}`}>
                                <div className="flex items-center gap-2">
                                  <Monitor className={`w-4 h-4 ${d.is_trusted ? "text-emerald-400" : "text-rose-400"}`} />
                                  <div className="text-[9px]">
                                    <div className="text-white font-bold">{d.device_name}</div>
                                    <div className="text-slate-500">{d.os} · {d.browser} · {d.ip_address}</div>
                                  </div>
                                </div>
                                <span className={`text-[7px] font-bold px-1.5 py-0.5 rounded border ${d.is_trusted ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" : "text-rose-400 border-rose-500/30 bg-rose-500/10"}`}>
                                  {d.is_trusted ? "TRUSTED" : "UNTRUSTED"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Observed devices */}
                        <div>
                          <div className="text-[7px] text-slate-500 uppercase mb-2">Observed Devices ({deviceHistory.observed_devices.length})</div>
                          <div className="overflow-x-auto border border-slate-900 rounded">
                            <table className="w-full text-[8px]">
                              <thead className="bg-slate-950 text-slate-500 text-[7px] uppercase">
                                <tr>
                                  <th className="px-3 py-2 text-left">Device</th>
                                  <th className="px-3 py-2 text-left">OS</th>
                                  <th className="px-3 py-2 text-left">Browser</th>
                                  <th className="px-3 py-2 text-left">Last IP</th>
                                  <th className="px-3 py-2 text-left">Last Seen</th>
                                  <th className="px-3 py-2 text-center">Count</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-900">
                                {deviceHistory.observed_devices.map((d, i) => (
                                  <tr key={i} className="hover:bg-slate-900/30">
                                    <td className="px-3 py-1.5 text-white font-bold">{d.device}</td>
                                    <td className="px-3 py-1.5 text-slate-400">{d.os}</td>
                                    <td className="px-3 py-1.5 text-slate-400">{d.browser}</td>
                                    <td className="px-3 py-1.5 text-blue-400">{d.last_ip}</td>
                                    <td className="px-3 py-1.5 text-slate-500">{formatTimeIST(d.last_seen)}</td>
                                    <td className="px-3 py-1.5 text-center text-slate-300">{d.count}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ── LOCATIONS TAB ── */}
                    {activeTab === "locations" && (
                      <div className="space-y-4">
                        <div className="text-[9px] text-white font-bold uppercase">Location & IP History</div>
                        <div className="grid grid-cols-1 gap-2">
                          {locationHistory.map((loc, i) => {
                            const isFirst = i === 0;
                            return (
                              <div key={i} className={`p-3 rounded border flex items-center justify-between ${isFirst ? "border-blue-500/20 bg-blue-950/10" : "border-slate-900 bg-slate-950/40"}`}>
                                <div className="flex items-center gap-2">
                                  <MapPin className={`w-3.5 h-3.5 ${isFirst ? "text-blue-400" : "text-slate-500"}`} />
                                  <div className="text-[9px]">
                                    <div className={`font-bold ${isFirst ? "text-white" : "text-slate-300"}`}>{loc.location}</div>
                                    <div className="text-slate-500">IP: {loc.ip_address}</div>
                                  </div>
                                </div>
                                <div className="text-right text-[7px]">
                                  {isFirst && <div className="text-blue-400 font-bold mb-0.5">LAST KNOWN</div>}
                                  <div className="text-slate-500">{formatDateTimeIST(loc.last_seen)}</div>
                                  <div className="text-slate-600">{loc.count} events</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {locationHistory.length > 1 && (
                          <div className="p-3 rounded border border-amber-500/20 bg-amber-950/10 text-[8px]">
                            <div className="flex items-center gap-2 text-amber-400 font-bold mb-1">
                              <AlertTriangle className="w-3 h-3" />
                              Impossible Travel Analysis
                            </div>
                            <div className="text-slate-400">
                              {locationHistory.length} unique locations detected. Cross-location activity within short timeframes may indicate account sharing or credential compromise.
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── GRAPH VIEW TAB ── */}
                    {activeTab === "graph" && profile && (
                      <div className="space-y-3">
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="text-[9px] text-white font-bold uppercase">Investigation Relationship Graph</div>
                            <div className="text-[7px] text-slate-500 uppercase">Hover nodes to highlight connections</div>
                          </div>
                          <div className="text-[7px] text-slate-500 uppercase">{events.length} events analyzed</div>
                        </div>
                        <InvestigationGraph profile={profile} events={events} />
                      </div>
                    )}

                    {/* ── CASE MANAGEMENT TAB ── */}
                    {activeTab === "case" && (
                      <div className="space-y-4">
                        {/* Create new case */}
                        <div className="p-4 bg-slate-950/60 rounded border border-slate-800 space-y-3">
                          <div className="text-[9px] text-white font-bold uppercase flex items-center gap-2">
                            <Plus className="w-3.5 h-3.5 text-blue-400" />
                            Open New Investigation Case
                          </div>
                          <input
                            value={newCaseTitle}
                            onChange={e => setNewCaseTitle(e.target.value)}
                            placeholder="Case title..."
                            className="w-full bg-slate-900/60 border border-slate-800 rounded px-3 py-1.5 text-[9px] text-white placeholder-slate-600 focus:outline-none focus:border-slate-600"
                          />
                          <textarea
                            value={newCaseDesc}
                            onChange={e => setNewCaseDesc(e.target.value)}
                            placeholder="Case description / initial findings..."
                            rows={2}
                            className="w-full bg-slate-900/60 border border-slate-800 rounded px-3 py-1.5 text-[9px] text-white placeholder-slate-600 focus:outline-none focus:border-slate-600 resize-none"
                          />
                          <div className="flex gap-2">
                            <select
                              value={newCasePriority}
                              onChange={e => setNewCasePriority(e.target.value)}
                              className="bg-slate-900/60 border border-slate-800 rounded px-2 py-1 text-[9px] text-slate-300 focus:outline-none"
                            >
                              {["Critical", "High", "Medium", "Low"].map(p => <option key={p} value={p}>{p}</option>)}
                            </select>
                            <button
                              onClick={handleCreateCase}
                              disabled={creatingCase || !newCaseTitle.trim()}
                              className="flex-1 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-400 rounded text-[9px] font-bold uppercase transition-all cursor-pointer disabled:opacity-50"
                            >
                              {creatingCase ? "Creating..." : "Open Case"}
                            </button>
                          </div>
                        </div>

                        {/* Case list */}
                        {cases.length === 0 ? (
                          <div className="py-8 text-center text-slate-600 text-[8px] uppercase">No cases opened for this employee</div>
                        ) : (
                          cases.map(c => (
                            <div key={c.case_id} className="p-3 bg-slate-950/60 rounded border border-slate-900 space-y-2">
                              <div className="flex items-start justify-between">
                                <div>
                                  <div className="text-white font-bold text-[9px]">{c.title}</div>
                                  <div className="text-[7px] text-slate-500 mt-0.5">{c.case_id} · {c.analyst} · {formatDateIST(c.created_at)}</div>
                                </div>
                                <div className="flex gap-1">
                                  <span className={`text-[6px] px-1.5 py-0.5 rounded border font-bold uppercase ${getPriorityColor(c.priority)}`}>{c.priority}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <select
                                  value={c.status}
                                  onChange={e => handleCaseStatusUpdate(c.case_id, e.target.value)}
                                  className="bg-slate-900/60 border border-slate-800 rounded px-2 py-0.5 text-[8px] text-slate-300 focus:outline-none"
                                >
                                  {["Open", "Investigating", "Resolved", "Closed"].map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                                <div className="flex gap-2 text-[7px] text-slate-500 ml-auto">
                                  <span><MessageSquare className="w-3 h-3 inline mr-0.5" />{c.comment_count}</span>
                                  <span><FileText className="w-3 h-3 inline mr-0.5" />{c.evidence_count}</span>
                                </div>
                                <button
                                  onClick={() => loadComments(c.case_id)}
                                  className="text-[7px] text-blue-400 hover:text-blue-300 uppercase cursor-pointer"
                                >
                                  {selectedCaseId === c.case_id ? "Hide" : "Comments"}
                                </button>
                              </div>

                              {/* Comments section */}
                              {selectedCaseId === c.case_id && (
                                <div className="space-y-2 pt-2 border-t border-slate-900">
                                  {comments.map(comment => (
                                    <div key={comment.id} className="p-2 bg-slate-900/60 rounded text-[8px]">
                                      <div className="flex justify-between mb-0.5">
                                        <span className="text-blue-400 font-bold">{comment.analyst_name}</span>
                                        <span className="text-slate-600">{formatTimeIST(comment.created_at)}</span>
                                      </div>
                                      <div className="text-slate-300">{comment.message}</div>
                                    </div>
                                  ))}
                                  <div className="flex gap-2">
                                    <input
                                      value={newComment}
                                      onChange={e => setNewComment(e.target.value)}
                                      onKeyDown={e => { if (e.key === "Enter") handleAddComment(); }}
                                      placeholder="Add analyst note..."
                                      className="flex-1 bg-slate-900/60 border border-slate-800 rounded px-2 py-1 text-[8px] text-white placeholder-slate-600 focus:outline-none"
                                    />
                                    <button
                                      onClick={handleAddComment}
                                      className="p-1.5 bg-blue-500/10 border border-blue-500/30 text-blue-400 rounded hover:bg-blue-500/20 transition-all cursor-pointer"
                                    >
                                      <Send className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}

                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          </>
        )}
      </main>

      {/* ─── RIGHT: AI Investigation Assistant ──────────────────────────────── */}
      <aside className="w-80 shrink-0 border-l border-slate-900 bg-slate-950/70 flex flex-col overflow-hidden">
        <div className="p-3 border-b border-slate-900 shrink-0">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-blue-400" />
            <span className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">AI Assistant</span>
            <span className="ml-auto text-[7px] text-emerald-400 animate-pulse">● ONLINE</span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <AIPanel
            profile={profile}
            events={events}
            onAction={handleAction}
            actionLoading={actionLoading}
          />
        </div>
      </aside>

    </div>
  );
};
