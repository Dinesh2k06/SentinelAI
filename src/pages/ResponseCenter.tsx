import React, { useEffect, useState } from "react";
import { api } from "../utils/api";
import { formatDateTimeIST, formatTimeIST } from "../utils/dateHelper";
import { 
  ShieldAlert, Settings, PlayCircle, Clock, Trash2, AlertTriangle, Send, RefreshCw
} from "lucide-react";

interface Policy {
  id: number;
  name: string;
  condition_ast: string;
  response_action: string;
  is_active: boolean;
}

interface Incident {
  id: number;
  incident_id: string;
  employee_id: string;
  severity: string;
  evidence: string;
  timeline: string; // JSON string
  recommendation: string;
  status: string;
  telemetry?: string; // JSON string
  created_at: string;
}

interface ActionLog {
  id: number;
  employee_id: string;
  action_taken: string;
  reason: string;
  confidence: number;
  timestamp: string;
}

interface OverrideUser {
  employee_id: string;
  name: string;
  role: string;
  department: string;
  restricted_at: string;
}

export const ResponseCenter: React.FC = () => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [history, setHistory] = useState<ActionLog[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<OverrideUser[]>([]);
  const [restrictedUsers, setRestrictedUsers] = useState<OverrideUser[]>([]);

  // New Policy Form State
  const [newPolicyName, setNewPolicyName] = useState("");
  const [newConditionAst, setNewConditionAst] = useState(
    '{"and": [{"field": "risk_score", "operator": "gte", "value": "60"}, {"field": "target_resource", "operator": "contains", "value": "payroll"}]}'
  );
  const [newResponseAction, setNewResponseAction] = useState("Request MFA");
  const [policyCreateLoading, setPolicyCreateLoading] = useState(false);
  
  // Inspected Incident
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);

  // Simulation Form State
  const [simRisk, setSimRisk] = useState(50);
  const [simActivity, setSimActivity] = useState("Mass Download");
  const [simResource, setSimResource] = useState("Payroll Database");
  const [simEmpId, setSimEmpId] = useState("EMP-024");
  const [simulationResult, setSimulationResult] = useState<any | null>(null);
  const [simulating, setSimulating] = useState(false);

  const loadResponseData = async () => {
    try {
      const [incRes, polRes, histRes, liveRes] = await Promise.all([
        api.get("/api/response/incidents"),
        api.get("/api/response/policies"),
        api.get("/api/response/history"),
        api.get("/api/response/live-response")
      ]);
      setIncidents(incRes.data);
      setPolicies(polRes.data);
      setHistory(histRes.data);
      setBlockedUsers(liveRes.data.blocked_users);
      setRestrictedUsers(liveRes.data.restricted_sessions);
    } catch (err) {
      console.error("Failed to load response engine dashboard data", err);
    }
  };

  useEffect(() => {
    loadResponseData();
    const interval = setInterval(loadResponseData, 7000);
    return () => clearInterval(interval);
  }, []);

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPolicyName || !newConditionAst) return;
    
    // Check validation of JSON AST syntax
    try {
      JSON.parse(newConditionAst);
    } catch (err) {
      alert("Invalid JSON syntax in Condition AST. Please check parameters.");
      return;
    }

    setPolicyCreateLoading(true);
    try {
      await api.post("/api/response/policies", {
        name: newPolicyName,
        condition_ast: newConditionAst,
        response_action: newResponseAction
      });
      setNewPolicyName("");
      setNewConditionAst('{"and": [{"field": "risk_score", "operator": "gte", "value": "60"}]}');
      loadResponseData();
    } catch (err) {
      console.error("Failed to compile policy", err);
    } finally {
      setPolicyCreateLoading(false);
    }
  };

  const handleDeletePolicy = async (id: number) => {
    try {
      await api.delete(`/api/response/policies/${id}`);
      loadResponseData();
    } catch (err) {
      console.error("Failed to remove policy rule", err);
    }
  };

  const handleUpdateIncidentStatus = async (incidentId: string, newStatus: string) => {
    try {
      await api.put(`/api/response/incidents/${incidentId}`, {
        status: newStatus
      });
      loadResponseData();
    } catch (err) {
      console.error("Failed to update incident status", err);
    }
  };

  const handleSessionControl = async (employeeId: string, action: string) => {
    try {
      await api.post("/api/response/session-control", {
        employee_id: employeeId,
        action: action
      });
      loadResponseData();
    } catch (err) {
      console.error("Failed to execute override control", err);
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    setSimulationResult(null);
    try {
      const res = await api.post("/api/response/simulate", {
        risk_score: Number(simRisk),
        activity: simActivity,
        target_resource: simResource,
        employee_id: simEmpId
      });
      setSimulationResult(res.data);
    } catch (err) {
      console.error("Failed to run policy simulator", err);
    } finally {
      setSimulating(false);
    }
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev) {
      case "Critical": return "bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold animate-pulse";
      case "High": return "bg-orange-500/15 text-orange-400 border border-orange-500/20";
      case "Medium": return "bg-amber-500/10 text-amber-400 border border-amber-500/20";
      default: return "bg-slate-500/10 text-slate-400 border border-slate-500/10";
    }
  };

  // Logical parser formatter for displaying JSON AST rules as readable query text
  const formatAST = (astString: string): string => {
    try {
      const node = JSON.parse(astString);
      return formatASTNode(node);
    } catch (err) {
      return astString;
    }
  };

  const formatASTNode = (node: any): string => {
    if (!node || typeof node !== "object") return "";
    if ("and" in node && Array.isArray(node.and)) {
      return `(${node.and.map(formatASTNode).join(" AND ")})`;
    }
    if ("or" in node && Array.isArray(node.or)) {
      return `(${node.or.map(formatASTNode).join(" OR ")})`;
    }
    if ("not" in node) {
      return `NOT (${formatASTNode(node.not)})`;
    }
    if ("field" in node && "operator" in node && "value" in node) {
      const opMap: Record<string, string> = {
        eq: "=",
        neq: "!=",
        contains: "contains",
        gt: ">",
        lt: "<",
        gte: ">=",
        lte: "<="
      };
      const friendlyOp = opMap[node.operator.toLowerCase()] || node.operator;
      return `${node.field} ${friendlyOp} '${node.value}'`;
    }
    return "";
  };

  return (
    <div className="space-y-6">
      
      {/* 1. Incidents & Active Blocked overrides */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Incident Board */}
        <div className="lg:col-span-2 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4 flex flex-col h-[400px]">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Active Security Incident Ledger
              </h3>
            </div>
            <span className="text-[9px] uppercase text-slate-500 font-mono-security">
              {incidents.filter(i => i.status === "Open").length} Open alerts
            </span>
          </div>

          <div className="overflow-y-auto flex-1 pr-1 font-mono-security text-[10px] space-y-3">
            {incidents.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-700 text-[10px] uppercase">
                [ NO INCIDENTS GENERATED ]
              </div>
            ) : (
              incidents.map((inc) => (
                <div key={inc.incident_id} className="p-3 bg-slate-950/60 border border-slate-900 rounded space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-white font-bold">{inc.incident_id} (Employee: {inc.employee_id})</span>
                    <div className="flex items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold ${getSeverityBadge(inc.severity)}`}>
                        {inc.severity}
                      </span>
                      <button
                        onClick={() => setSelectedIncident(selectedIncident?.incident_id === inc.incident_id ? null : inc)}
                        className="px-2 py-0.5 bg-blue-500/5 hover:bg-blue-500/10 border border-blue-500/15 hover:border-blue-500/30 text-blue-400 rounded text-[8px] cursor-pointer"
                      >
                        {selectedIncident?.incident_id === inc.incident_id ? "Hide Telemetry" : "SOC Details"}
                      </button>
                      <select
                        value={inc.status}
                        onChange={(e) => handleUpdateIncidentStatus(inc.incident_id, e.target.value)}
                        className="bg-slate-950 border border-slate-850 px-1 py-0.5 rounded text-[9px] text-slate-300 font-bold focus:outline-none"
                      >
                        <option value="Open">Open</option>
                        <option value="Investigating">Investigating</option>
                        <option value="Resolved">Resolved</option>
                        <option value="False Positive">False Positive</option>
                      </select>
                    </div>
                  </div>
                  
                  <div className="text-slate-400 text-[9px]">
                    EVIDENCE: {inc.evidence}
                  </div>

                  {/* Expandable Incident telemetry snapshot */}
                  {selectedIncident?.incident_id === inc.incident_id && inc.telemetry && (
                    <div className="mt-2 p-2 bg-slate-950 border border-slate-900 rounded font-mono-security text-[8px] text-slate-400 space-y-1">
                      <span className="text-slate-500 font-bold block">SOC EVIDENCE TELEMETRY SNAPSHOT</span>
                      <pre className="overflow-x-auto text-[8px] max-h-28 text-emerald-500/90 whitespace-pre-wrap select-text">
                        {JSON.stringify(JSON.parse(inc.telemetry), null, 2)}
                      </pre>
                    </div>
                  )}
                  
                  <div className="text-slate-500 text-[9px] flex justify-between border-t border-slate-900/60 pt-1.5">
                    <span>RECOMMENDATION: <span className="text-emerald-400 font-medium">{inc.recommendation}</span></span>
                    <span>{formatTimeIST(inc.created_at)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Locked Users & Overrides Controls */}
        <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4 flex flex-col h-[400px]">
          <div className="flex items-center gap-2 mb-1 justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Session Control Overrides
              </h3>
            </div>
            <span className="text-[9px] text-slate-500 font-mono-security">
              {blockedUsers.length + restrictedUsers.length} Active Rules
            </span>
          </div>

          <div className="overflow-y-auto flex-1 pr-1 font-mono-security text-[10px] space-y-3">
            
            {/* Blocked Accounts */}
            <div>
              <span className="text-[9px] text-slate-500 block uppercase font-bold mb-2">LOCKED CREDENTIALS ({blockedUsers.length})</span>
              {blockedUsers.length === 0 ? (
                <div className="p-3 bg-slate-950/20 border border-slate-900/40 text-center text-slate-600 uppercase text-[9px] rounded">
                  No accounts locked
                </div>
              ) : (
                <div className="space-y-1.5">
                  {blockedUsers.map(user => (
                    <div key={user.employee_id} className="p-2 bg-rose-950/10 border border-rose-500/10 rounded flex justify-between items-center">
                      <div>
                        <span className="font-bold text-rose-400">{user.employee_id}</span>
                        <span className="text-[8px] text-slate-500 block">{user.name} ({user.department})</span>
                      </div>
                      <button
                        onClick={() => handleSessionControl(user.employee_id, "resume")}
                        className="px-2 py-0.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 rounded text-[9px] cursor-pointer"
                      >
                        Unlock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Restricted Sessions */}
            <div>
              <span className="text-[9px] text-slate-500 block uppercase font-bold mb-2">RESTRICTED BANDWIDTH ({restrictedUsers.length})</span>
              {restrictedUsers.length === 0 ? (
                <div className="p-3 bg-slate-950/20 border border-slate-900/40 text-center text-slate-600 uppercase text-[9px] rounded">
                  No restricted sessions
                </div>
              ) : (
                <div className="space-y-1.5">
                  {restrictedUsers.map(user => (
                    <div key={user.employee_id} className="p-2 bg-amber-950/10 border border-amber-500/10 rounded flex justify-between items-center">
                      <div>
                        <span className="font-bold text-amber-400">{user.employee_id}</span>
                        <span className="text-[8px] text-slate-500 block">{user.name} ({user.role})</span>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => handleSessionControl(user.employee_id, "resume")}
                          className="px-2 py-0.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 rounded text-[9px] cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          onClick={() => handleSessionControl(user.employee_id, "logout")}
                          className="px-2 py-0.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 rounded text-[9px] cursor-pointer"
                        >
                          Lock
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      </div>

      {/* 2. AST Policy Builder & Live Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* AST custom builder */}
        <div className="lg:col-span-2 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
          <div className="flex items-center gap-2 mb-1 justify-between">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                Dynamic AST Policy Builder Console
              </h3>
            </div>
          </div>

          {/* Form to add policy AST */}
          <form onSubmit={handleCreatePolicy} className="grid grid-cols-1 md:grid-cols-5 gap-3 p-3 bg-slate-950 border border-slate-900 rounded font-mono-security text-[10px]">
            <div className="space-y-1 col-span-1">
              <label className="text-slate-500 block uppercase">Policy Name</label>
              <input
                type="text"
                placeholder="e.g. Core System Block"
                value={newPolicyName}
                onChange={(e) => setNewPolicyName(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 text-white focus:outline-none rounded text-[10px]"
                required
              />
            </div>
            
            <div className="space-y-1 col-span-2">
              <label className="text-slate-500 block uppercase">Logical AST Expression JSON</label>
              <input
                type="text"
                value={newConditionAst}
                onChange={(e) => setNewConditionAst(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 text-white font-mono-security text-[10px] focus:outline-none rounded"
                required
              />
            </div>

            <div className="space-y-1 col-span-1">
              <label className="text-slate-500 block uppercase">Response Enforced</label>
              <select
                value={newResponseAction}
                onChange={(e) => setNewResponseAction(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 text-white focus:outline-none rounded text-[10px] h-[28px]"
              >
                <option value="Allow">Allow</option>
                <option value="Monitor">Monitor</option>
                <option value="Request MFA">Request MFA</option>
                <option value="Restrict Download">Restrict Download</option>
                <option value="Read Only Mode">Read Only Mode</option>
                <option value="Account Lock">Account Lock</option>
                <option value="Notify SOC">Notify SOC</option>
              </select>
            </div>

            <div className="flex items-end col-span-1">
              <button
                type="submit"
                disabled={policyCreateLoading}
                className="w-full py-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 hover:border-blue-500/40 text-blue-400 font-bold rounded cursor-pointer transition-all flex items-center justify-center gap-1 text-[9px] uppercase h-[28px]"
              >
                <Send className="w-3.5 h-3.5" /> Commit AST
              </button>
            </div>
          </form>

          {/* Active Policies Table */}
          <div className="overflow-x-auto border border-slate-900 bg-slate-950/30 rounded font-mono-security text-[10px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 text-[8px] uppercase">
                  <th className="py-2.5 px-3">Rule Name</th>
                  <th className="py-2.5 px-3">Logical AST Filter Statement</th>
                  <th className="py-2.5 px-3">Response Measure</th>
                  <th className="py-2.5 px-3 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/60">
                {policies.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-950/50">
                    <td className="py-2 px-3 text-white font-bold">{p.name}</td>
                    <td className="py-2 px-3 text-slate-400 max-w-[320px] truncate" title={p.condition_ast}>
                      IF <span className="text-emerald-400 font-semibold">{formatAST(p.condition_ast)}</span>
                    </td>
                    <td className="py-2 px-3 font-semibold text-rose-400">{p.response_action}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => handleDeletePolicy(p.id)}
                        className="p-1 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 rounded text-rose-500/60 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Simulator Diagnostic Box */}
        <div className="lg:col-span-1 glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-1 justify-between">
            <div className="flex items-center gap-2">
              <PlayCircle className="w-4 h-4 text-emerald-400 animate-pulse" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
                AI Response Policy Simulator
              </h3>
            </div>
          </div>

          <form onSubmit={handleRunSimulation} className="space-y-2.5 font-mono-security text-[9px] uppercase">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-slate-500">Risk Score</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={simRisk}
                  onChange={(e) => setSimRisk(Number(e.target.value))}
                  className="w-full px-2 py-1 bg-slate-950 border border-slate-900 text-white focus:outline-none rounded"
                />
              </div>
              <div className="space-y-1">
                <label className="text-slate-500">Employee ID</label>
                <input
                  type="text"
                  value={simEmpId}
                  onChange={(e) => setSimEmpId(e.target.value)}
                  className="w-full px-2 py-1 bg-slate-950 border border-slate-900 text-white focus:outline-none rounded"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-slate-500">Activity</label>
              <input
                type="text"
                value={simActivity}
                onChange={(e) => setSimActivity(e.target.value)}
                className="w-full px-2 py-1 bg-slate-950 border border-slate-900 text-white focus:outline-none rounded"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-500">Target Resource</label>
              <input
                type="text"
                value={simResource}
                onChange={(e) => setSimResource(e.target.value)}
                className="w-full px-2 py-1 bg-slate-950 border border-slate-900 text-white focus:outline-none rounded"
              />
            </div>

            <button
              type="submit"
              disabled={simulating}
              className="w-full py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 hover:border-emerald-500/40 text-emerald-400 font-bold rounded cursor-pointer transition-all flex items-center justify-center gap-1 uppercase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${simulating ? "animate-spin" : ""}`} /> Run Diagnostic Simulation
            </button>
          </form>

          {/* Result diagnostic output */}
          <div className="mt-3 bg-slate-950 border border-slate-900 rounded p-3 flex-1 overflow-y-auto max-h-[140px] font-mono-security text-[9px] space-y-2">
            <span className="text-slate-500 block">SIMULATION ENGINE DIAGNOSTICS</span>
            {simulationResult ? (
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">ACTIONS:</span>
                  <span className="text-rose-400 font-bold">{simulationResult.actions_triggered.join(", ") || "Allow"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">AI CONFIDENCE:</span>
                  <span className="text-white font-bold">{simulationResult.confidence}</span>
                </div>
                <div className="text-slate-400 text-[8px] border-t border-slate-900 pt-1">
                  BIZ IMPACT: {simulationResult.business_impact}
                </div>
                <div className="text-slate-400 text-[8px]">
                  REASONS: {simulationResult.reasons.join("; ")}
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-800 text-[8px]">
                [ WAITING FOR DIAGNOSTIC EXECUTION ]
              </div>
            )}
          </div>
        </div>

      </div>

      {/* 3. Action Audit Logs */}
      <div className="glass-panel tech-corners rounded-lg p-5 border border-slate-800/80 space-y-4">
        <div className="flex justify-between items-center border-b border-slate-900 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-400" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security">
              Adaptive Response Actions Audit Ledger
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-900 bg-slate-950/30 rounded font-mono-security text-[9px]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-900 bg-slate-950 text-slate-500 uppercase">
                <th className="py-2 px-3 w-1/6">Timestamp</th>
                <th className="py-2 px-3 w-1/8">Employee</th>
                <th className="py-2 px-3 w-1/6 text-rose-400">Action Enacted</th>
                <th className="py-2 px-3 w-1/2">Reason triggers</th>
                <th className="py-2 px-3 w-1/12 text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/60">
              {history.map((log) => (
                <tr key={log.id} className="hover:bg-slate-950/50">
                  <td className="py-1.5 px-3 text-slate-500">{formatDateTimeIST(log.timestamp)}</td>
                  <td className="py-1.5 px-3 text-white font-bold">{log.employee_id}</td>
                  <td className="py-1.5 px-3 font-semibold text-slate-200">{log.action_taken}</td>
                  <td className="py-1.5 px-3 text-slate-400 truncate max-w-[200px]" title={log.reason}>{log.reason}</td>
                  <td className="py-1.5 px-3 text-right text-slate-300">{(log.confidence * 100).toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
