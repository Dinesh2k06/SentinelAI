import React, { useState, useEffect, useRef } from "react";
import {
  Play, Pause, RefreshCw, Terminal, Cpu,
  Award, FileText, ChevronRight, Zap
} from "lucide-react";
import { api } from "../utils/api";

interface Employee {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  office_location: string;
}

interface AttackTemplate {
  id: number;
  name: string;
  category: string;
  severity: string;
  description: string;
  steps: string;
  estimated_duration_mins: number;
  target_resource: string;
}

interface AttackHistory {
  id: number;
  session_id: string;
  employee_id: string;
  employee_name: string;
  attack_type: string;
  target_resource: string;
  severity: string;
  status: string;
  started_at: string;
  ended_at: string;
  detection_time_sec: number | null;
  response_time_sec: number | null;
  investigation_time_sec: number | null;
  data_loss_prevented_mb: number | null;
  business_impact: string | null;
  ai_confidence: number | null;
}

interface NetworkNode {
  id: string;
  label: string;
  type: "branch" | "server" | "database" | "employee" | "cloud";
  status: "nominal" | "warning" | "compromised";
  x: number;
  y: number;
}

interface NetworkLink {
  source: string;
  target: string;
}



export const DigitalTwin: React.FC = () => {
  // Simulator State
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionID, setSessionID] = useState<string | null>(null);
  const [eps, setEps] = useState(0.0);
  const [eventsCount, setEventsCount] = useState(0);
  const [activeAttacks, setActiveAttacks] = useState(0);

  // Entities lists
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [templates, setTemplates] = useState<AttackTemplate[]>([]);
  const [history, setHistory] = useState<AttackHistory[]>([]);

  // Wizard Selectors
  const [selectedEmp, setSelectedEmp] = useState<string>("");
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("High");
  const [selectedDuration, setSelectedDuration] = useState<number>(5);
  const [targetResource, setTargetResource] = useState<string>("");
  const [injecting, setInjecting] = useState(false);

  // Replay timeline state
  const [selectedHistory, setSelectedHistory] = useState<AttackHistory | null>(null);
  const [replaySteps, setReplaySteps] = useState<any[]>([]);
  const [replayIndex, setReplayIndex] = useState<number>(-1);
  const [isPlayingReplay, setIsPlayingReplay] = useState(false);
  const [replayIntervalId, setReplayIntervalId] = useState<any>(null);

  // Training results tracking
  const [trainingMode, setTrainingMode] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [incorrectCount, setIncorrectCount] = useState(0);
  const [responseTimeAccum, setResponseTimeAccum] = useState(0);

  // Active view tabs
  const [subTab, setSubTab] = useState<"twin" | "history" | "training">("twin");
  const [postMortemReport, setPostMortemReport] = useState<any>(null);

  // Animated particles for Digital Twin
  const [particles, setParticles] = useState<Array<{ id: number; linkIdx: number; progress: number }>>([]);
  const particleIdRef = useRef(0);

  // Network topology layout nodes
  const networkNodes: NetworkNode[] = [
    { id: "ny_branch", label: "New York HQ Branch", type: "branch", status: "nominal", x: 100, y: 150 },
    { id: "india_branch", label: "India Branch Hub", type: "branch", status: "nominal", x: 100, y: 350 },
    { id: "active_directory", label: "Active Directory Domain", type: "server", status: "nominal", x: 300, y: 100 },
    { id: "swift_gateway", label: "Swift Transaction Gateway", type: "server", status: "nominal", x: 300, y: 250 },
    { id: "hrms_portal", label: "HRMS Portal Server", type: "server", status: "nominal", x: 300, y: 400 },
    { id: "aws_cloud", label: "AWS Management Console", type: "cloud", status: "nominal", x: 500, y: 150 },
    { id: "sap_ledger", label: "SAP Financial Ledger", type: "server", status: "nominal", x: 500, y: 350 },
    { id: "oracle_db", label: "Oracle Core Database", type: "database", status: "nominal", x: 700, y: 250 }
  ];

  const networkLinks: NetworkLink[] = [
    { source: "ny_branch", target: "active_directory" },
    { source: "ny_branch", target: "swift_gateway" },
    { source: "india_branch", target: "swift_gateway" },
    { source: "india_branch", target: "hrms_portal" },
    { source: "active_directory", target: "aws_cloud" },
    { source: "swift_gateway", target: "sap_ledger" },
    { source: "hrms_portal", target: "sap_ledger" },
    { source: "aws_cloud", target: "oracle_db" },
    { source: "sap_ledger", target: "oracle_db" }
  ];

  // Load baseline resources
  useEffect(() => {
    loadStatus();
    loadEmployees();
    loadTemplates();
    loadHistory();

    const statusPoller = setInterval(() => {
      loadStatus();
    }, 4000);

    return () => clearInterval(statusPoller);
  }, []);

  // Sync node health status from active history items
  const getTwinNodes = () => {
    const updatedNodes = [...networkNodes];
    const activeRuns = history.filter(h => h.status === "Active");
    
    if (activeRuns.length > 0) {
      activeRuns.forEach(run => {
        // Mark target database or cloud as warning/compromised
        if (run.target_resource.toLowerCase().includes("oracle")) {
          const dbNode = updatedNodes.find(n => n.id === "oracle_db");
          if (dbNode) dbNode.status = "compromised";
        }
        if (run.target_resource.toLowerCase().includes("aws") || run.target_resource.toLowerCase().includes("iam")) {
          const cloudNode = updatedNodes.find(n => n.id === "aws_cloud");
          if (cloudNode) cloudNode.status = "compromised";
        }
        if (run.target_resource.toLowerCase().includes("payroll") || run.target_resource.toLowerCase().includes("hrms")) {
          const hrNode = updatedNodes.find(n => n.id === "hrms_portal");
          if (hrNode) hrNode.status = "compromised";
        }
        if (run.target_resource.toLowerCase().includes("swift")) {
          const swiftNode = updatedNodes.find(n => n.id === "swift_gateway");
          if (swiftNode) swiftNode.status = "compromised";
        }
      });
    }
    return updatedNodes;
  };

  // Generate real-time animated SVG packet traffic along connections
  useEffect(() => {
    if (!sessionActive) return;
    
    // Spawn new packets depending on live EPS velocity
    const spawnInterval = setInterval(() => {
      const activeLinkCount = networkLinks.length;
      if (activeLinkCount > 0) {
        const randomLinkIdx = Math.floor(Math.random() * activeLinkCount);
        setParticles(prev => [
          ...prev,
          { id: particleIdRef.current++, linkIdx: randomLinkIdx, progress: 0 }
        ]);
      }
    }, Math.max(100, 1000 / Math.max(1, eps)));

    // Animate packet movements
    const animFrame = setInterval(() => {
      setParticles(prev => 
        prev
          .map(p => ({ ...p, progress: p.progress + 0.02 }))
          .filter(p => p.progress <= 1.0)
      );
    }, 30);

    return () => {
      clearInterval(spawnInterval);
      clearInterval(animFrame);
    };
  }, [sessionActive, eps]);

  // Load API resources
  const loadStatus = async () => {
    try {
      const res = await api.get("/api/simulation/status");
      setSessionActive(res.data.status === "Running");
      setSessionID(res.data.session_id);
      setEps(res.data.eps);
      setEventsCount(res.data.events_generated_count);
      setActiveAttacks(res.data.active_attacks_count);
    } catch (err) {
      console.error("Failed to load simulation status", err);
    }
  };

  const loadEmployees = async () => {
    try {
      const res = await api.get("/api/employees");
      setEmployees(res.data);
      if (res.data.length > 0) setSelectedEmp(res.data[0].employee_id);
    } catch (err) {
      console.error("Failed to load employees list", err);
    }
  };

  const loadTemplates = async () => {
    try {
      const res = await api.get("/api/simulation/templates");
      setTemplates(res.data);
      if (res.data.length > 0) {
        setSelectedTemplate(res.data[0].name);
        setTargetResource(res.data[0].target_resource || "Oracle Core DB");
      }
    } catch (err) {
      console.error("Failed to load templates", err);
    }
  };

  const loadHistory = async () => {
    try {
      const res = await api.get("/api/simulation/history");
      setHistory(res.data);
    } catch (err) {
      console.error("Failed to load history log", err);
    }
  };

  const toggleSession = async () => {
    try {
      if (sessionActive) {
        await api.post("/api/simulation/stop");
        setSessionActive(false);
      } else {
        await api.post("/api/simulation/start", { analyst_username: "SOC Analyst" });
        setSessionActive(true);
      }
      loadStatus();
    } catch (err) {
      console.error("Failed to toggle session state", err);
    }
  };

  // Update target resource selection when template changes
  const handleTemplateChange = (tmplName: string) => {
    setSelectedTemplate(tmplName);
    const tmpl = templates.find(t => t.name === tmplName);
    if (tmpl) {
      setTargetResource(tmpl.target_resource || "Oracle Core DB");
    }
  };

  // Inject attack via Wizard
  const handleInjectAttack = async () => {
    if (!selectedEmp || !selectedTemplate) return;
    setInjecting(true);
    try {
      await api.post("/api/simulation/attack", {
        employee_id: selectedEmp,
        template_name: selectedTemplate,
        severity: selectedSeverity,
        duration_mins: selectedDuration,
        target_resource: targetResource
      });
      loadStatus();
      loadHistory();
      alert("Insider attack scenario injected into Digital Twin database pipeline.");
    } catch (err) {
      console.error("Failed to inject attack", err);
    } finally {
      setInjecting(false);
    }
  };

  // Quick Inject: Random Attack
  const handleInjectRandom = async () => {
    if (employees.length === 0 || templates.length === 0) return;
    const randomEmp = employees[Math.floor(Math.random() * employees.length)];
    const randomTpl = templates[Math.floor(Math.random() * templates.length)];
    
    try {
      await api.post("/api/simulation/attack", {
        employee_id: randomEmp.employee_id,
        template_name: randomTpl.name,
        severity: "High",
        duration_mins: 5,
        target_resource: randomTpl.target_resource || "Core Database System"
      });
      loadStatus();
      loadHistory();
      alert(`Random Attack Triggered: ${randomTpl.name} by ${randomEmp.name}`);
    } catch (err) {
      console.error("Failed to inject random attack", err);
    }
  };

  // Quick Inject: Concurrent attacks
  const handleInjectMultiple = async () => {
    if (employees.length < 3 || templates.length < 3) return;
    
    try {
      // Trigger HR Payroll Attack
      const emp1 = employees.find(e => e.role.includes("HR") || e.role.includes("Support")) || employees[0];
      const tpl1 = templates.find(t => t.name.includes("Payroll")) || templates[0];
      
      // Trigger Database DBA Attack
      const emp2 = employees.find(e => e.role.includes("Database") || e.role.includes("Admin")) || employees[1];
      const tpl2 = templates.find(t => t.name.includes("Insider Data") || t.name.includes("DBA")) || templates[1];

      // Trigger Cloud VPN Attack
      const emp3 = employees.find(e => e.role.includes("Cloud") || e.role.includes("Officer")) || employees[2];
      const tpl3 = templates.find(t => t.name.includes("VPN") || t.name.includes("shadow")) || templates[2];

      await Promise.all([
        api.post("/api/simulation/attack", {
          employee_id: emp1.employee_id,
          template_name: tpl1.name,
          severity: "Critical",
          duration_mins: 5,
          target_resource: tpl1.target_resource
        }),
        api.post("/api/simulation/attack", {
          employee_id: emp2.employee_id,
          template_name: tpl2.name,
          severity: "Critical",
          duration_mins: 5,
          target_resource: tpl2.target_resource
        }),
        api.post("/api/simulation/attack", {
          employee_id: emp3.employee_id,
          template_name: tpl3.name,
          severity: "High",
          duration_mins: 5,
          target_resource: tpl3.target_resource
        })
      ]);
      
      loadStatus();
      loadHistory();
      alert("Simulated concurrent MultiVector attacks (HR Payroll + DBA Exfiltration + VPN Tunneling) loaded.");
    } catch (err) {
      console.error("Failed to spawn concurrent attacks", err);
    }
  };

  // Load Replay Timelines
  const loadReplayTimeline = async (hist: AttackHistory) => {
    setSelectedHistory(hist);
    setPostMortemReport(null);
    setIsPlayingReplay(false);
    if (replayIntervalId) clearInterval(replayIntervalId);
    
    try {
      const res = await api.get(`/api/simulation/replay/${hist.id}`);
      setReplaySteps(res.data);
      setReplayIndex(res.data.length > 0 ? 0 : -1);
    } catch (err) {
      console.error("Failed to load replay data", err);
    }
  };

  // Timeline Step-through Player
  const startReplay = () => {
    if (replaySteps.length === 0) return;
    setIsPlayingReplay(true);
    
    const interval = setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= replaySteps.length - 1) {
          clearInterval(interval);
          setIsPlayingReplay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2000);
    setReplayIntervalId(interval);
  };

  const pauseReplay = () => {
    setIsPlayingReplay(false);
    if (replayIntervalId) {
      clearInterval(replayIntervalId);
      setReplayIntervalId(null);
    }
  };

  const stepNext = () => {
    if (replayIndex < replaySteps.length - 1) {
      setReplayIndex(prev => prev + 1);
    }
  };

  const stepPrev = () => {
    if (replayIndex > 0) {
      setReplayIndex(prev => prev - 1);
    }
  };

  // Load compiled executive post-mortems
  const loadReport = async (hist: AttackHistory) => {
    try {
      const res = await api.get(`/api/simulation/reports/${hist.id}`);
      setPostMortemReport(res.data);
    } catch (err) {
      console.error("Failed to load reports summary", err);
    }
  };

  // Training results submission
  const handleCompleteTraining = async () => {
    if (!sessionID) return;
    
    // Scored evaluation formulas
    const avgResponse = correctCount > 0 ? Math.round(responseTimeAccum / correctCount) : 45;
    const finalScore = Math.max(0, 100 - (avgResponse / 2) - (incorrectCount * 25));

    try {
      await api.post("/api/simulation/training", {
        session_id: sessionID,
        analyst_username: "SOC Practice User",
        accuracy: Math.round((correctCount / max(1, correctCount + incorrectCount)) * 100),
        speed_sec: avgResponse,
        correct_actions: correctCount,
        incorrect_actions: incorrectCount,
        score: finalScore
      });
      alert(`Training results submitted. Score: ${finalScore}/100. Verification Complete.`);
      loadHistory();
      
      // Reset practice states
      setCorrectCount(0);
      setIncorrectCount(0);
      setResponseTimeAccum(0);
    } catch (err) {
      console.error("Failed to save training practice", err);
    }
  };

  const max = (a: number, b: number) => Math.max(a, b);

  return (
    <div className="space-y-6 font-mono-security text-[10px] uppercase select-none">
      
      {/* 1. Header controls deck */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 border border-slate-900 bg-slate-950/40 rounded-lg backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Cpu className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-white tracking-widest">Digital Twin & Attack Simulation Lab</h2>
            <p className="text-[7.5px] text-slate-500 mt-0.5">Insider threat scenario test center // state validation environment</p>
          </div>
        </div>

        {/* Global controllers dashboard */}
        <div className="flex flex-wrap items-center gap-3">
          
          <div className="px-3 py-1.5 rounded border border-slate-900 bg-slate-950/70 text-[8px] flex items-center gap-4">
            <div>
              <span className="text-slate-600 block">Lab Status</span>
              <span className={`font-bold block ${sessionActive ? "text-emerald-400" : "text-slate-500"}`}>
                {sessionActive ? "ACTIVE" : "STANDBY"}
              </span>
            </div>
            <div>
              <span className="text-slate-600 block">EPS Rate</span>
              <span className="text-blue-400 font-bold block">{eps.toFixed(1)}/s</span>
            </div>
            <div>
              <span className="text-slate-600 block">Total Events</span>
              <span className="text-slate-300 font-bold block">{eventsCount}</span>
            </div>
            <div>
              <span className="text-slate-600 block">Active Attacks</span>
              <span className="text-rose-500 font-bold block">{activeAttacks}</span>
            </div>
          </div>

          <button
            onClick={toggleSession}
            className={`px-4 py-2 border rounded font-bold uppercase transition-all duration-200 cursor-pointer flex items-center gap-1.5 text-[9px] ${
              sessionActive 
                ? "bg-rose-500/10 border-rose-500/35 text-rose-400 hover:bg-rose-500/20" 
                : "bg-emerald-500/10 border-emerald-500/35 text-emerald-400 hover:bg-emerald-500/20"
            }`}
          >
            {sessionActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {sessionActive ? "PAUSE TWIN" : "START TWIN"}
          </button>
        </div>
      </div>

      {/* Primary tabs switcher */}
      <div className="flex border-b border-slate-900 bg-slate-950/20">
        {[
          { id: "twin", label: "Twin Topology Visualizer" },
          { id: "history", label: "Attack Library & Timeline" },
          { id: "training", label: "Training & Practice Sandbox" }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setSubTab(tab.id as any)}
            className={`px-4 py-2.5 border-b-2 font-bold uppercase transition-all text-[9.5px] cursor-pointer ${
              subTab === tab.id
                ? "border-blue-500 text-blue-400 bg-blue-500/5"
                : "border-transparent text-slate-500 hover:text-slate-300"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 2. Main content switchboard */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        
        {/* VIEW A: DIGITAL TWIN TOPOLOGY */}
        {subTab === "twin" && (
          <>
            {/* SVG Visualizer Canvas */}
            <div className="lg:col-span-3 border border-slate-900 bg-slate-950/30 rounded-lg p-4 relative min-h-[500px] flex items-center justify-center overflow-hidden">
              <div className="absolute top-3 left-3 select-none flex items-center gap-1.5 text-slate-550 text-[8px] bg-slate-950/70 border border-slate-900 px-2 py-1 rounded">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping"></span>
                <span>SentinelAI Twin Network Topology Live</span>
              </div>
              
              <svg width="100%" height="450" className="max-w-4xl">
                <defs>
                  {/* Glowing filter effects for SVG nodes */}
                  <filter id="glow-nominal" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="6" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                  <filter id="glow-compromised" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="8" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                  <filter id="glow-warning" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="8" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                </defs>

                {/* 1. Connections links rendering */}
                {networkLinks.map((link, idx) => {
                  const sourceNode = networkNodes.find(n => n.id === link.source);
                  const targetNode = networkNodes.find(n => n.id === link.target);
                  if (!sourceNode || !targetNode) return null;
                  
                  return (
                    <g key={idx}>
                      <line
                        x1={sourceNode.x}
                        y1={sourceNode.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke="#0f172a"
                        strokeWidth="3.5"
                      />
                      <line
                        x1={sourceNode.x}
                        y1={sourceNode.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke="#1e293b"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}

                {/* 2. Animated packet particles flow */}
                {particles.map(p => {
                  const link = networkLinks[p.linkIdx];
                  if (!link) return null;
                  const sourceNode = networkNodes.find(n => n.id === link.source);
                  const targetNode = networkNodes.find(n => n.id === link.target);
                  if (!sourceNode || !targetNode) return null;

                  const x = sourceNode.x + (targetNode.x - sourceNode.x) * p.progress;
                  const y = sourceNode.y + (targetNode.y - sourceNode.y) * p.progress;

                  return (
                    <circle
                      key={p.id}
                      cx={x}
                      cy={y}
                      r="2.5"
                      fill="#38bdf8"
                      className="shadow-sm shadow-blue-500/50"
                    />
                  );
                })}

                {/* 3. Render Nodes */}
                {getTwinNodes().map(node => {
                  const isCompromised = node.status === "compromised";
                  const isWarning = node.status === "warning";
                  const color = isCompromised ? "#f43f5e" : isWarning ? "#f59e0b" : "#10b981";
                  const glowFilter = isCompromised ? "url(#glow-compromised)" : isWarning ? "url(#glow-warning)" : "url(#glow-nominal)";
                  
                  return (
                    <g key={node.id} className="cursor-pointer">
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r="18"
                        fill="#020617"
                        stroke={color}
                        strokeWidth="2"
                        filter={glowFilter}
                        opacity={isCompromised ? 0.95 : 0.8}
                      />
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r="6"
                        fill={color}
                        className={isCompromised ? "animate-pulse" : ""}
                      />
                      <text
                        x={node.x}
                        y={node.y + 32}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="7.5"
                        fontWeight="bold"
                        className="font-mono-security"
                      >
                        {node.label}
                      </text>
                      <text
                        x={node.x}
                        y={node.y + 42}
                        textAnchor="middle"
                        fill={isCompromised ? "#f43f5e" : "#475569"}
                        fontSize="6"
                        fontWeight="bold"
                        className="font-mono-security"
                      >
                        {isCompromised ? "ALERT: INTUSION VECTOR" : "STATE: HEALTHY"}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Simulation Wizard side panels */}
            <div className="space-y-6">
              
              {/* Attack builder controls widget */}
              <div className="p-4 border border-slate-900 bg-slate-950/60 rounded-lg space-y-4">
                <span className="text-[8.5px] text-slate-500 font-bold tracking-widest block border-b border-slate-900 pb-2">ATTACK SIMULATOR WIZARD</span>
                
                <div className="space-y-3">
                  <div>
                    <label className="text-[7.5px] text-slate-550 block font-bold mb-1">1. Target Employee</label>
                    <select
                      value={selectedEmp}
                      onChange={(e) => setSelectedEmp(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-900 rounded p-2 text-slate-350 text-[9px] focus:outline-none focus:border-slate-800"
                    >
                      {employees.map(emp => (
                        <option key={emp.employee_id} value={emp.employee_id}>
                          {emp.name} ({emp.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[7.5px] text-slate-550 block font-bold mb-1">2. Attack Template Type</label>
                    <select
                      value={selectedTemplate}
                      onChange={(e) => handleTemplateChange(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-900 rounded p-2 text-slate-350 text-[9px] focus:outline-none focus:border-slate-800"
                    >
                      {templates.map(tmpl => (
                        <option key={tmpl.id} value={tmpl.name}>
                          {tmpl.name} ({tmpl.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[7.5px] text-slate-550 block font-bold mb-1">3. Target Asset Endpoint</label>
                    <input
                      type="text"
                      value={targetResource}
                      onChange={(e) => setTargetResource(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-900 rounded p-2 text-slate-300 text-[9px] focus:outline-none focus:border-slate-800 font-mono-security"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[7.5px] text-slate-550 block font-bold mb-1">Severity</label>
                      <select
                        value={selectedSeverity}
                        onChange={(e) => setSelectedSeverity(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-900 rounded p-2 text-slate-350 text-[9px] focus:outline-none"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[7.5px] text-slate-550 block font-bold mb-1">Duration (Min)</label>
                      <input
                        type="number"
                        value={selectedDuration}
                        onChange={(e) => setSelectedDuration(parseInt(e.target.value) || 5)}
                        className="w-full bg-slate-950 border border-slate-900 rounded p-2 text-slate-300 text-[9px] focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleInjectAttack}
                    disabled={injecting || !sessionActive}
                    className="w-full py-2.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/35 text-blue-400 font-bold rounded cursor-pointer transition-all flex items-center justify-center gap-1.5 text-[9px]"
                  >
                    {injecting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>INJECTING ATTACK...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5 text-blue-400" />
                        <span>LAUNCH ATTACK</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Scenarios Quick Injectors controls widget */}
              <div className="p-4 border border-slate-900 bg-slate-950/60 rounded-lg space-y-3 select-none">
                <span className="text-[8.5px] text-slate-500 font-bold tracking-widest block border-b border-slate-900 pb-2">QUICK MULTI-ATTACKS PANEL</span>
                <div className="space-y-2">
                  <button
                    onClick={handleInjectRandom}
                    disabled={!sessionActive}
                    className="w-full text-left p-2.5 bg-slate-950/50 hover:bg-slate-900 border border-slate-900 hover:border-slate-800 rounded font-mono-security text-[8.5px] text-slate-400 hover:text-white transition-all cursor-pointer flex justify-between items-center"
                  >
                    <span>INJECT RANDOM ATTACK</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                  </button>

                  <button
                    onClick={handleInjectMultiple}
                    disabled={!sessionActive}
                    className="w-full text-left p-2.5 bg-slate-950/50 hover:bg-slate-900 border border-slate-900 hover:border-slate-800 rounded font-mono-security text-[8.5px] text-slate-400 hover:text-white transition-all cursor-pointer flex justify-between items-center"
                  >
                    <span>SPAWN CONCURRENT SCENARIOS</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                  </button>
                </div>
              </div>

            </div>
          </>
        )}

        {/* VIEW B: ATTACK REPLAY & SCENARIO TIMELINE */}
        {subTab === "history" && (
          <>
            {/* History runs listing ledger */}
            <div className="lg:col-span-1 border border-slate-900 bg-slate-950/40 rounded-lg p-4 space-y-4 max-h-[560px] overflow-y-auto scrollbar-premium">
              <span className="text-[8.5px] text-slate-500 font-bold tracking-widest block border-b border-slate-900 pb-2">SIMULATION RUN HISTORY</span>
              <div className="space-y-2">
                {history.length === 0 ? (
                  <div className="text-center text-slate-650 py-10 uppercase text-[8.5px]">Empty ledger</div>
                ) : (
                  history.map((hist) => (
                    <button
                      key={hist.id}
                      onClick={() => loadReplayTimeline(hist)}
                      className={`w-full text-left p-3 border rounded text-[8.5px] uppercase transition-all cursor-pointer block ${
                        selectedHistory?.id === hist.id 
                          ? "bg-blue-950/20 border-blue-500/35 text-blue-400" 
                          : "bg-slate-950/40 border-slate-900 text-slate-500 hover:text-slate-350 hover:border-slate-850"
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold truncate max-w-[120px]">{hist.attack_type}</span>
                        <span className={`font-mono text-[7px] font-bold px-1.5 py-0.5 rounded ${
                          hist.status === "Active" ? "bg-rose-500/10 text-rose-400 border border-rose-500/20 animate-pulse" : "bg-slate-900 text-slate-400"
                        }`}>{hist.status}</span>
                      </div>
                      <span className="text-slate-600 block truncate">Target: {hist.employee_name} ({hist.employee_id})</span>
                      <span className="text-[7.5px] text-slate-650 block mt-1">{new Date(hist.started_at).toLocaleString()}</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Replay display desk */}
            <div className="lg:col-span-3 border border-slate-900 bg-slate-950/30 rounded-lg p-5 flex flex-col justify-between min-h-[500px]">
              
              {selectedHistory ? (
                <div className="space-y-6 flex-1 flex flex-col justify-between">
                  
                  {/* Replay top action cards */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between border-b border-slate-900 pb-3 gap-4">
                      <div>
                        <span className="text-[8px] bg-rose-500/10 border border-rose-500/20 text-rose-400 px-2 py-0.5 rounded font-bold uppercase inline-block mb-1">
                          {selectedHistory.attack_type} Timeline Replay
                        </span>
                        <h3 className="text-xs font-bold text-white tracking-widest uppercase">Target Vector: {selectedHistory.employee_name} ({selectedHistory.employee_id})</h3>
                      </div>

                      <div className="flex items-center gap-2 select-none">
                        <button
                          onClick={loadReport.bind(null, selectedHistory)}
                          className="px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-400 rounded font-bold uppercase text-[8px] flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View PM Report
                        </button>
                      </div>
                    </div>

                    {/* Timeline player bar */}
                    {replaySteps.length > 0 && (
                      <div className="p-3 border border-slate-900/60 bg-slate-950/60 rounded flex items-center justify-between select-none">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={stepPrev}
                            disabled={replayIndex <= 0}
                            className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4 rotate-180" />
                          </button>
                          
                          <button
                            onClick={isPlayingReplay ? pauseReplay : startReplay}
                            className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded font-bold text-[8.5px] uppercase cursor-pointer flex items-center gap-1.5"
                          >
                            {isPlayingReplay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            {isPlayingReplay ? "PAUSE" : "AUTOPLAY"}
                          </button>

                          <button
                            onClick={stepNext}
                            disabled={replayIndex >= replaySteps.length - 1}
                            className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="text-[8.5px] text-slate-500">
                          Timeline Step: <span className="text-white font-bold">{replayIndex + 1}</span> / {replaySteps.length}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Replay timeline items rendering */}
                  {postMortemReport ? (
                    <div className="flex-1 overflow-y-auto bg-slate-950/50 border border-slate-900 rounded p-5 my-4 max-h-[340px] text-slate-300 font-mono-security text-[9.5px] leading-relaxed uppercase scrollbar-premium printable-sheet relative">
                      <div className="absolute top-2 right-2 select-none">
                        <button
                          onClick={() => window.print()}
                          className="px-2 py-0.5 bg-slate-950 border border-slate-850 hover:border-slate-700 text-slate-400 hover:text-white text-[7.5px] rounded cursor-pointer"
                        >
                          Print PDF
                        </button>
                      </div>
                      
                      <div className="space-y-4">
                        {postMortemReport.report_md.split("\n").map((line: string, idx: number) => {
                          if (line.startsWith("# ")) {
                            return <h3 key={idx} className="text-xs font-bold text-white tracking-wider border-b border-slate-900 pb-1.5 mb-2">{line.replace("#", "")}</h3>;
                          }
                          if (line.startsWith("## ")) {
                            return <h4 key={idx} className="text-[10px] font-bold text-blue-400 mt-4 mb-2">{line.replace("##", "")}</h4>;
                          }
                          if (line.startsWith("- ")) {
                            return <div key={idx} className="flex gap-2 items-start my-1"><div className="w-1 h-1 bg-blue-500 rounded-full mt-1.5 shrink-0" /><span>{line.substring(2)}</span></div>;
                          }
                          if (line.startsWith("|")) {
                            return null; // bypass headers markdown
                          }
                          return <p key={idx} className="my-1.5 text-slate-350">{line}</p>;
                        })}
                      </div>
                    </div>
                  ) : replaySteps.length > 0 ? (
                    <div className="flex-1 overflow-y-auto space-y-2.5 my-4 max-h-[300px] pr-1 scrollbar-premium select-text">
                      {replaySteps.slice(0, replayIndex + 1).map((step, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded border text-[9px] ${
                            step.event_data.is_malicious 
                              ? "bg-rose-950/15 border-rose-500/20 text-rose-300" 
                              : "bg-slate-950/40 border-slate-900 text-slate-300"
                          }`}
                        >
                          <div className="flex justify-between items-center text-[7.5px] text-slate-500 mb-1">
                            <span>STEP {step.event_index + 1}: {step.event_data.activity}</span>
                            <span>{new Date(step.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <div className="font-semibold">{step.event_data.details || `Access executed on resource ${step.event_data.target_resource}.`}</div>
                          <div className="text-[8px] text-slate-550 mt-1 font-bold">RESOURCE TARGET: {step.event_data.target_resource}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col justify-center items-center py-20 text-center select-none text-slate-650">
                      <Terminal className="w-10 h-10 mb-2 opacity-20 animate-pulse" />
                      <span>NO TIMELINE EVENTS RECORDED FOR REPLAY</span>
                    </div>
                  )}

                  {/* Scored summaries */}
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3 border-t border-slate-900/60 pt-4 text-center select-none">
                    <div className="p-2 border border-slate-900 bg-slate-950/50 rounded">
                      <span className="text-[7.5px] text-slate-550 block">AI Detection</span>
                      <span className="text-[10px] text-blue-400 font-bold block">
                        {selectedHistory.detection_time_sec ? `+${selectedHistory.detection_time_sec}s` : "STANDBY"}
                      </span>
                    </div>
                    <div className="p-2 border border-slate-900 bg-slate-950/50 rounded">
                      <span className="text-[7.5px] text-slate-550 block">Mitigation SLA</span>
                      <span className="text-[10px] text-indigo-400 font-bold block">
                        {selectedHistory.response_time_sec ? `+${selectedHistory.response_time_sec}s` : "STANDBY"}
                      </span>
                    </div>
                    <div className="p-2 border border-slate-900 bg-slate-950/50 rounded">
                      <span className="text-[7.5px] text-slate-550 block">Loss Prevented</span>
                      <span className="text-[10px] text-emerald-400 font-bold block">
                        {selectedHistory.data_loss_prevented_mb ? `${selectedHistory.data_loss_prevented_mb} MB` : "0 MB"}
                      </span>
                    </div>
                    <div className="p-2 border border-slate-900 bg-slate-950/50 rounded">
                      <span className="text-[7.5px] text-slate-550 block">AI Confidence</span>
                      <span className="text-[10px] text-slate-350 font-bold block">
                        {selectedHistory.ai_confidence ? `${selectedHistory.ai_confidence}%` : "0%"}
                      </span>
                    </div>
                    <div className="p-2 border border-slate-900 bg-slate-950/50 rounded col-span-2 md:col-span-1">
                      <span className="text-[7.5px] text-slate-550 block">Impact Class</span>
                      <span className="text-[8px] text-slate-400 font-bold block truncate">
                        {selectedHistory.business_impact || "PENDING"}
                      </span>
                    </div>
                  </div>

                </div>
              ) : (
                <div className="h-full flex flex-col justify-center items-center text-center select-none text-slate-650">
                  <Terminal className="w-12 h-12 mb-2 opacity-25" />
                  <span className="uppercase text-[9px] font-bold">Select simulation history to activate playback dashboard</span>
                  <span className="text-[7px] max-w-[220px] block mt-1 uppercase text-slate-700">Timeline events, response speeds, exfiltration records and post-mortems will load here</span>
                </div>
              )}
            </div>
          </>
        )}

        {/* VIEW C: TRAINING SCOREBOARD */}
        {subTab === "training" && (
          <div className="lg:col-span-4 grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* KPI gauges */}
            <div className="p-5 border border-slate-900 bg-slate-950/40 rounded-lg space-y-6">
              <span className="text-[8.5px] text-slate-500 font-bold tracking-widest block border-b border-slate-900 pb-2">PRACTICE SANDBOX KPI SCOREBOARD</span>
              
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Current Accuracy:</span>
                  <span className="text-xs font-bold text-white">
                    {correctCount + incorrectCount > 0 
                      ? Math.round((correctCount / (correctCount + incorrectCount)) * 100) 
                      : 0}%
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Avg Response Delay:</span>
                  <span className="text-xs font-bold text-blue-400">
                    {correctCount > 0 ? Math.round(responseTimeAccum / correctCount) : 0} seconds
                  </span>
                </div>

                <div className="flex justify-between items-center border-t border-slate-900 pt-3">
                  <span className="text-slate-400 font-bold">Mitigated Scenarios:</span>
                  <span className="text-xs font-bold text-emerald-400">{correctCount}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold">Exfiltration Leaks:</span>
                  <span className="text-xs font-bold text-rose-500">{incorrectCount}</span>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-900">
                <button
                  onClick={() => {
                    setTrainingMode(!trainingMode);
                    if (!trainingMode) {
                      setCorrectCount(0);
                      setIncorrectCount(0);
                      setResponseTimeAccum(0);
                      alert("SOC Analyst Incident Response training practice mode activated. Speed, accuracy, and mitigation SLA will be recorded.");
                    }
                  }}
                  className={`w-full py-2.5 border rounded font-bold uppercase text-[9px] transition-all cursor-pointer ${
                    trainingMode 
                      ? "bg-amber-500/10 border-amber-500/35 text-amber-400 hover:bg-amber-500/20" 
                      : "bg-blue-500/10 border-blue-500/35 text-blue-400 hover:bg-blue-500/20"
                  }`}
                >
                  {trainingMode ? "STOP TRAINING MODE" : "ACTIVATE TRAINING MODE"}
                </button>
              </div>
            </div>

            {/* Interactive console logger */}
            <div className="md:col-span-2 p-5 border border-slate-900 bg-slate-950/40 rounded-lg flex flex-col justify-between min-h-[300px]">
              
              <div className="space-y-4 flex-1">
                <span className="text-[8.5px] text-slate-500 font-bold tracking-widest block border-b border-slate-900 pb-2">PRACTICE INTERACTION GATEWAY</span>
                
                {trainingMode ? (
                  <div className="space-y-3">
                    <div className="p-3 border border-amber-500/10 bg-amber-500/5 text-amber-300 rounded text-[9.5px] uppercase">
                      <div className="flex items-center gap-1.5 mb-1.5 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span>
                        TRAINING SESSION INITIALIZED
                      </div>
                      Inject random simulation attacks to practice mitigating events. Monitor risk metrics in the Response Center workspace, restrict high-risk logins, and then submit validation scores here.
                    </div>

                    <div className="grid grid-cols-2 gap-4 my-4">
                      <button
                        onClick={() => {
                          setCorrectCount(prev => prev + 1);
                          setResponseTimeAccum(prev => prev + 12);
                        }}
                        className="py-3 bg-emerald-500/5 hover:bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold uppercase rounded cursor-pointer transition-all text-[8.5px]"
                      >
                        SIMULATED MITIGATION SLA SUCCESS (+12s)
                      </button>

                      <button
                        onClick={() => {
                          setIncorrectCount(prev => prev + 1);
                        }}
                        className="py-3 bg-rose-500/5 hover:bg-rose-500/10 border border-rose-500/30 text-rose-400 font-bold uppercase rounded cursor-pointer transition-all text-[8.5px]"
                      >
                        SIMULATED MITIGATION SLA FAIL (Leak)
                      </button>
                    </div>

                    <div className="pt-4 border-t border-slate-900 select-none">
                      <button
                        onClick={handleCompleteTraining}
                        disabled={correctCount + incorrectCount === 0}
                        className="w-full py-2 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-400 font-bold uppercase rounded cursor-pointer transition-all text-[9.5px]"
                      >
                        COMPILE & SAVE TRAINING GRADE
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="h-full flex flex-col justify-center items-center py-10 text-center select-none text-slate-650">
                    <Award className="w-12 h-12 mb-2 opacity-20" />
                    <span>Practice Sandbox Inactive</span>
                    <span className="text-[7.5px] max-w-[200px] block mt-1 uppercase text-slate-700">Activate training mode to practice threat triage, measure response speeds, and update analyst score sheets</span>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
};
