import React, { useEffect, useState } from "react";
import { api } from "../utils/api";
import { formatDateTimeIST, formatDateIST } from "../utils/dateHelper";
import { 
  Brain, Cpu, User, Search, Database, Clock, Calendar, AlertTriangle, Globe, CheckCircle2, X
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface ClusterNode {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  x: number;
  y: number;
  cluster_id: number;
  learning_confidence: number;
  drift_score: number;
}

interface LearningStatus {
  total_profiles: number;
  employees_learned: number;
  employees_learning: number;
  average_confidence: number;
  high_drift_count: number;
  learning_progress: number;
}

interface BehaviourProfileSummary {
  id: number;
  employee_id: string;
  role: string;
  department: string;
  learning_confidence: number;
  stability: number;
  baseline_established: boolean;
  last_updated: string;
}

// Single employee detail response
interface BehaviourDetail {
  profile: {
    id: number;
    employee_id: string;
    role: string;
    department: string;
    learning_confidence: number;
    stability: number;
    baseline_established: boolean;
    last_updated: string;
    profile_data: string; // JSON string
  };
  timeline: Array<{
    date: string;
    activity_count: number;
    avg_login_time_offset: number;
    total_download_size: number;
    total_upload_size: number;
  }>;
  drifts: Array<{
    timestamp: string;
    drift_score: number;
    details: string;
  }>;
  sessions: Array<{
    id: number;
    timestamp: string;
    activity: string;
    target_resource: string;
    download_size: number;
    upload_size: number;
    is_malicious: boolean;
    location: string;
    ip_address: string;
    device: string;
  }>;
}

export const BehaviourAnalytics: React.FC = () => {
  const [learningStats, setLearningStats] = useState<LearningStatus | null>(null);
  const [profiles, setProfiles] = useState<BehaviourProfileSummary[]>([]);
  const [clusterNodes, setClusterNodes] = useState<ClusterNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<ClusterNode | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [employeeDetail, setEmployeeDetail] = useState<BehaviourDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Fetch telemetry + list + cluster nodes
  const loadData = async () => {
    try {
      const [statsRes, profilesRes, clustersRes] = await Promise.all([
        api.get("/api/behaviour/learning"),
        api.get("/api/behaviour/profiles"),
        api.get("/api/behaviour/clusters")
      ]);
      setLearningStats(statsRes.data);
      setProfiles(profilesRes.data);
      setClusterNodes(clustersRes.data);
    } catch (err) {
      console.error("Failed to load AI analytics profiles", err);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000); // Poll status every 10s
    return () => clearInterval(interval);
  }, []);

  // Fetch single employee detail
  const handleSelectEmployee = async (employeeId: string) => {
    setSelectedEmployeeId(employeeId);
    setDetailLoading(true);
    setEmployeeDetail(null);
    try {
      const res = await api.get(`/api/behaviour/profile/${employeeId}`);
      setEmployeeDetail(res.data);
    } catch (err) {
      console.error("Failed to fetch employee behaviour baseline details", err);
    } finally {
      setDetailLoading(false);
    }
  };

  const getClusterColor = (clusterId: number) => {
    const colors = [
      "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
      "text-blue-400 bg-blue-500/10 border-blue-500/30",
      "text-purple-400 bg-purple-500/10 border-purple-500/30",
      "text-cyan-400 bg-cyan-500/10 border-cyan-500/30",
      "text-amber-400 bg-amber-500/10 border-amber-500/30"
    ];
    return colors[clusterId % colors.length];
  };

  const getClusterDotStyle = (clusterId: number) => {
    const dots = [
      "#34d399", // emerald
      "#60a5fa", // blue
      "#c084fc", // purple
      "#22d3ee", // cyan
      "#fbbf24"  // amber
    ];
    return dots[clusterId % dots.length];
  };

  const formatMinutesToTime = (totalMinutes: number) => {
    const hrs = Math.floor(totalMinutes / 60);
    const mins = Math.floor(totalMinutes % 60);
    const ampm = hrs >= 12 ? "PM" : "AM";
    const displayHrs = hrs % 12 === 0 ? 12 : hrs % 12;
    return `${displayHrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")} ${ampm}`;
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  // Filter list
  const filteredProfiles = profiles.filter(p => 
    p.employee_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.department.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Parse details stats dictionary
  const statsDict = employeeDetail?.profile?.profile_data 
    ? JSON.parse(employeeDetail.profile.profile_data) 
    : null;

  return (
    <div className="space-y-6">
      
      {/* 1. Telemetry HUD */}
      {learningStats && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">TOTAL INGESTED PROFILES</span>
            <span className="text-white text-base font-bold block mt-1">
              {learningStats.total_profiles} EMPLOYEES
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">BASELINE COMPLETED</span>
            <span className="text-emerald-400 text-base font-bold block mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              {learningStats.employees_learned} STABLE
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">BASELINE TRAINING</span>
            <span className="text-blue-400 text-base font-bold block mt-1 flex items-center gap-1">
              <Cpu className="w-4 h-4 animate-pulse" />
              {learningStats.employees_learning} PROFILES
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">AI ENGINE CONFIDENCE</span>
            <span className="text-white text-base font-bold block mt-1">
              {(learningStats.average_confidence * 100).toFixed(1)}% MEAN
            </span>
          </div>

          <div className="glass-panel border border-slate-900 rounded-lg p-4 font-mono-security text-[10px]">
            <span className="text-slate-500 block uppercase">SIGNIFICANT DRIFT ALERTS</span>
            <span className={`text-base font-bold block mt-1 ${learningStats.high_drift_count > 0 ? "text-amber-400 animate-pulse" : "text-slate-400"}`}>
              {learningStats.high_drift_count} OBSERVATIONS
            </span>
          </div>
        </div>
      )}

      {/* 2. Main Analytics Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Visual Radar Cluster Plot */}
        <div className="lg:col-span-2 space-y-6">
          <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80">
            <div className="flex items-center gap-2 mb-4 justify-between">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-blue-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                  KMeans Employee Behaviour Space (PCA 2D projection)
                </h3>
              </div>
              <span className="text-[9px] uppercase text-slate-500 font-mono-security">
                Radar Scan Grid
              </span>
            </div>

            {/* SVG Radar Map */}
            <div className="relative w-full aspect-square md:aspect-[16/10] bg-slate-950 border border-slate-900 rounded overflow-hidden flex items-center justify-center">
              <div className="absolute inset-0 cyber-dot-grid opacity-30 pointer-events-none"></div>
              
              {/* Radar circular markings */}
              <svg className="absolute w-full h-full text-slate-900 pointer-events-none" viewBox="0 0 200 200">
                <circle cx="100" cy="100" r="80" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 3" />
                <circle cx="100" cy="100" r="50" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 3" />
                <circle cx="100" cy="100" r="20" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 3" />
                <line x1="100" y1="10" x2="100" y2="190" stroke="currentColor" strokeWidth="0.25" />
                <line x1="10" y1="100" x2="190" y2="100" stroke="currentColor" strokeWidth="0.25" />
              </svg>

              <svg className="w-full h-full relative z-10" viewBox="-100 -100 200 200">
                {clusterNodes.map((node) => (
                  <circle
                    key={node.employee_id}
                    cx={node.x}
                    cy={node.y}
                    r={selectedNode?.employee_id === node.employee_id ? 5.5 : 3.5}
                    fill={getClusterDotStyle(node.cluster_id)}
                    className="cursor-pointer transition-all hover:scale-150 duration-150"
                    onClick={() => {
                      setSelectedNode(node);
                      handleSelectEmployee(node.employee_id);
                    }}
                    style={{
                      filter: selectedNode?.employee_id === node.employee_id 
                        ? `drop-shadow(0 0 8px ${getClusterDotStyle(node.cluster_id)})` 
                        : "none",
                      opacity: selectedNode && selectedNode.employee_id !== node.employee_id ? 0.3 : 0.8
                    }}
                  />
                ))}
              </svg>

              {/* Hover/Selection Detail Card */}
              {selectedNode && (
                <div className="absolute bottom-4 left-4 right-4 bg-slate-950/95 border border-slate-800 p-3 rounded font-mono-security text-[10px] text-slate-300 backdrop-blur-md z-20 flex justify-between items-center">
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-slate-500">Selected Node:</span>
                    <div className="font-bold text-white text-xs mt-0.5">
                      {selectedNode.employee_id} - {selectedNode.name}
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {selectedNode.role} ({selectedNode.department})
                    </div>
                  </div>
                  
                  <div className="text-right flex items-center gap-4">
                    <div>
                      <div className="text-slate-500">DRIFT:</div>
                      <div className={`font-bold ${selectedNode.drift_score > 0.40 ? "text-amber-400" : "text-slate-300"}`}>
                        {selectedNode.drift_score.toFixed(2)}
                      </div>
                    </div>
                    
                    <div>
                      <div className="text-slate-500">CLUSTER:</div>
                      <span className={`px-2 py-0.5 rounded text-[9px] border font-bold ${getClusterColor(selectedNode.cluster_id)}`}>
                        GRP-{selectedNode.cluster_id}
                      </span>
                    </div>

                    <button 
                      onClick={() => setSelectedNode(null)} 
                      className="p-1 hover:bg-slate-900 rounded text-slate-500 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Searchable Profiling Cards */}
        <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 flex flex-col h-[500px]">
          <div className="flex items-center gap-2 mb-4 justify-between">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Employee Baselines
              </h3>
            </div>
            <span className="text-[9px] text-slate-500 font-mono-security">
              TOTAL: {profiles.length}
            </span>
          </div>

          {/* Search bar */}
          <div className="relative mb-3">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter by ID, role, dept..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-900 rounded text-[11px] font-mono-security text-white focus:outline-none focus:border-blue-500 transition-all placeholder-slate-600"
            />
          </div>

          {/* Profile lists */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredProfiles.map((prof) => (
              <div
                key={prof.employee_id}
                onClick={() => handleSelectEmployee(prof.employee_id)}
                className={`p-3 rounded border text-[10px] font-mono-security cursor-pointer transition-all ${
                  selectedEmployeeId === prof.employee_id
                    ? "bg-blue-950/20 border-blue-500/40 text-white"
                    : "bg-slate-950/50 border-slate-900/80 hover:border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-300">{prof.employee_id}</span>
                  <span className={`text-[8px] uppercase tracking-wider px-1.5 py-0.2 rounded border ${
                    prof.baseline_established 
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
                      : "bg-blue-500/10 text-blue-400 border-blue-500/20"
                  }`}>
                    {prof.baseline_established ? "Stable" : "Learning"}
                  </span>
                </div>
                
                <div className="mt-1.5 text-slate-500">
                  ROLE: <span className="text-slate-300 font-semibold">{prof.role}</span>
                </div>
                <div className="text-slate-500">
                  DEPT: <span className="text-slate-300 uppercase">{prof.department}</span>
                </div>
                
                <div className="mt-2 flex justify-between items-center text-[9px] border-t border-slate-900/60 pt-2">
                  <span>CONFIDENCE:</span>
                  <span className="font-bold text-slate-300">{(prof.learning_confidence * 100).toFixed(0)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Selected Profile Inspector Panel */}
      <AnimatePresence>
        {selectedEmployeeId && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-6"
          >
            <div className="flex justify-between items-center border-b border-slate-900 pb-3">
              <div className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-blue-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono-security">
                  BEHAVIOURAL PROFILE ANALYSIS // {selectedEmployeeId}
                </h3>
              </div>
              <button
                onClick={() => setSelectedEmployeeId(null)}
                className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-white transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading ? (
              <div className="py-12 text-center font-mono-security text-[11px] text-slate-500 uppercase tracking-widest animate-pulse">
                [ ACCESSING FINGERPRINT DATABASE // LOADING ]
              </div>
            ) : employeeDetail ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Column A: Behaviour stats baseline */}
                <div className="space-y-4 font-mono-security text-[11px]">
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-400" />
                      Baseline Schedules
                    </h4>
                    
                    <div className="space-y-2 text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">MEAN LOGIN:</span>
                        <span className="text-slate-300 font-bold">{formatMinutesToTime(statsDict?.avg_login_time)}</span>
                      </div>
                      
                      <div className="flex justify-between">
                        <span className="text-slate-500">MEAN LOGOUT:</span>
                        <span className="text-slate-300 font-bold">{formatMinutesToTime(statsDict?.avg_logout_time)}</span>
                      </div>
                      
                      <div className="flex justify-between">
                        <span className="text-slate-500">AVG SESSION LENGTH:</span>
                        <span className="text-slate-300 font-bold">{statsDict?.avg_session_length ? `${statsDict.avg_session_length.toFixed(1)} mins` : "Unknown"}</span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">NIGHT ACTIVITIES:</span>
                        <span className="text-slate-300 font-bold">{statsDict?.night_events_count || 0} Events</span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">WEEKEND ACTIVITIES:</span>
                        <span className="text-slate-300 font-bold">{statsDict?.weekend_events_count || 0} Events</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-950 p-4 border border-slate-900 rounded">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-blue-400" />
                      Asset baselines
                    </h4>
                    
                    <div className="space-y-2 text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">AVG DOWNLOAD SIZE:</span>
                        <span className="text-slate-300 font-bold">{formatBytes(statsDict?.avg_download_size || 0)}</span>
                      </div>
                      
                      <div className="flex justify-between">
                        <span className="text-slate-500">AVG UPLOAD SIZE:</span>
                        <span className="text-slate-300 font-bold">{formatBytes(statsDict?.avg_upload_size || 0)}</span>
                      </div>
                      
                      <div className="flex justify-between">
                        <span className="text-slate-500">PREFERRED DEVICE:</span>
                        <span className="text-slate-300 font-bold truncate max-w-[120px]">{statsDict?.devices ? Object.keys(statsDict.devices)[0] || "Dell Latit." : "-"}</span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">FAVOURITE DB:</span>
                        <span className="text-slate-300 font-bold truncate max-w-[120px]">{statsDict?.databases ? Object.keys(statsDict.databases)[0] || "Oracle Core" : "-"}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Column B: Timeline & Drift Alerts */}
                <div className="space-y-4 font-mono-security text-[11px] lg:col-span-2">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-slate-950 p-3 border border-slate-900 rounded text-center">
                      <span className="text-slate-500 text-[8px] block uppercase">LEARNING CONFIDENCE</span>
                      <span className="text-white text-base font-bold mt-1 block">
                        {(employeeDetail.profile.learning_confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                    
                    <div className="bg-slate-950 p-3 border border-slate-900 rounded text-center">
                      <span className="text-slate-500 text-[8px] block uppercase">BEHAVIOUR STABILITY</span>
                      <span className="text-white text-base font-bold mt-1 block">
                        {(employeeDetail.profile.stability * 100).toFixed(0)}%
                      </span>
                    </div>

                    <div className="bg-slate-950 p-3 border border-slate-900 rounded text-center">
                      <span className="text-slate-500 text-[8px] block uppercase">BEHAVIOUR DRIFT</span>
                      <span className={`text-base font-bold mt-1 block ${employeeDetail.drifts.length > 0 ? "text-amber-400" : "text-slate-300"}`}>
                        {employeeDetail.drifts[0]?.drift_score ? employeeDetail.drifts[0].drift_score.toFixed(2) : "0.00"}
                      </span>
                    </div>
                  </div>

                  {/* Drift logs timeline */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded h-40 overflow-y-auto">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      Behaviour drift observations
                    </h4>

                    {employeeDetail.drifts.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-wider">
                        [ NO DRIFT ALERT LOGS RECORDED ]
                      </div>
                    ) : (
                      <div className="space-y-2 mt-2">
                        {employeeDetail.drifts.map((d, index) => (
                          <div key={index} className="p-2 border border-slate-900/80 bg-slate-950/80 rounded text-[9px] flex gap-2">
                            <span className="text-slate-650 font-bold shrink-0">{formatDateIST(d.timestamp)}</span>
                            <div>
                              <span className="text-amber-400 font-bold">DRIFT {d.drift_score.toFixed(2)}</span>: {d.details}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* History timeline log list */}
                  <div className="bg-slate-950 p-4 border border-slate-900 rounded h-40 overflow-y-auto">
                    <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-blue-400" />
                      Daily Behaviour Timeline
                    </h4>

                    {employeeDetail.timeline.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-slate-700 text-[9px] uppercase tracking-wider">
                        [ NO TIMELINE ENTRIES DETECTED ]
                      </div>
                    ) : (
                      <div className="space-y-1.5 mt-2">
                        {employeeDetail.timeline.map((t, idx) => (
                          <div key={idx} className="flex justify-between items-center text-[9px] py-1 border-b border-slate-900">
                            <span className="text-slate-400 font-bold">{t.date}</span>
                            <span className="text-slate-500">ACTIVITIES: <span className="text-slate-300 font-semibold">{t.activity_count}</span></span>
                            <span className="text-slate-500">MEAN LOGIN: <span className="text-slate-300 font-semibold">{formatMinutesToTime(t.avg_login_time_offset)}</span></span>
                            <span className="text-slate-500">DL: <span className="text-blue-500 font-bold">{formatBytes(t.total_download_size)}</span></span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* historical sessions list */}
                <div className="lg:col-span-3 bg-slate-950 p-4 border border-slate-900 rounded h-56 overflow-y-auto">
                  <h4 className="text-[10px] font-bold text-white uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-blue-400" />
                    Last 15 Security Logs Profiled
                  </h4>

                  <div className="overflow-x-auto border border-slate-900 rounded">
                    <table className="w-full text-left border-collapse text-[9px] font-mono-security table-layout-fixed">
                      <thead>
                        <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 uppercase">
                          <th className="py-2 px-3 font-medium w-1/4">Timestamp</th>
                          <th className="py-2 px-3 font-medium w-1/5">Activity</th>
                          <th className="py-2 px-3 font-medium w-1/4">Target Resource</th>
                          <th className="py-2 px-3 font-medium w-1/6">Transfer Sizes</th>
                          <th className="py-2 px-3 font-medium text-right w-1/6">Locale</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/60">
                        {employeeDetail.sessions.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-950/80 transition-colors">
                            <td className="py-1 px-3 text-slate-500">
                              {formatDateTimeIST(s.timestamp)}
                            </td>
                            <td className="py-1 px-3 text-white font-semibold">
                              {s.activity}
                            </td>
                            <td className="py-1 px-3 text-slate-400 truncate" title={s.target_resource}>
                              {s.target_resource}
                            </td>
                            <td className="py-1 px-3 text-blue-400">
                              {s.download_size > 0 && `DL: ${formatBytes(s.download_size)} `}
                              {s.upload_size > 0 && `UL: ${formatBytes(s.upload_size)}`}
                            </td>
                            <td className="py-1 px-3 text-right text-slate-500 truncate">
                              {s.location}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
