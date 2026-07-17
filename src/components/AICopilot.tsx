import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain, Send, X, MessageSquare, ChevronRight, Copy, Check, Volume2, VolumeX,
  Plus, Pin, Bookmark, RefreshCw, FileText, Trash2, Maximize2, Mic, Cpu, User
} from "lucide-react";
import { api } from "../utils/api";
import { formatDateTimeIST } from "../utils/dateHelper";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  response_structured?: any;
}

interface CopilotReport {
  id: number;
  report_id: string;
  title: string;
  target_audience: string;
  report_type: string;
  summary: string;
  content: string;
  created_at: string;
}

interface SavedQuery {
  id: number;
  title: string;
  query_text: string;
}

interface PinnedInsight {
  id: number;
  title: string;
  insight_type: string;
  content: string;
}

interface AICopilotProps {
  isFullPage?: boolean;
}

export const AICopilot: React.FC<AICopilotProps> = ({ isFullPage = false }) => {
  // Drawer visibility & size
  const [isOpen, setIsOpen] = useState(false);
  const [width, setWidth] = useState(420);
  const [activeTab, setActiveTab] = useState<"chat" | "reports" | "queries" | "insights">("chat");

  // Chat parameters
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  
  // SSE Streaming state
  const [streamText, setStreamText] = useState("");

  // Speech & Voice State
  const [voiceActive, setVoiceActive] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  
  // Copilot entities
  const [reports, setReports] = useState<CopilotReport[]>([]);
  const [savedQueries, setSavedQueries] = useState<SavedQuery[]>([]);
  const [pinnedInsights, setPinnedInsights] = useState<PinnedInsight[]>([]);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // New report compiler state
  const [reportAudience, setReportAudience] = useState("CISO");
  const [reportType, setReportType] = useState("Incident");
  const [generatingReport, setGeneratingReport] = useState(false);
  const [activeReport, setActiveReport] = useState<CopilotReport | null>(null);

  // Ref tags for scrolling
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const resizerRef = useRef<HTMLDivElement>(null);
  const synthRef = useRef<SpeechSynthesis | null>(window.speechSynthesis);

  // Suggested questions list
  const suggestedPrompts = [
    "Why was Employee EMP102 blocked?",
    "Show today's highest risk employees.",
    "Which department is currently most vulnerable?",
    "Summarize today's incidents.",
    "Explain risk score for DBA001.",
    "Show behaviour changes for DBA001.",
    "List employees using unknown devices.",
    "Show all payroll access today.",
    "Generate executive summary.",
    "Predict tomorrow's risk trend.",
    "Who downloaded the largest files today?",
    "What insider attack patterns are emerging?",
    "Generate incident report."
  ];

  // Load baseline resources on mount
  useEffect(() => {
    if (isOpen || isFullPage) {
      loadReports();
      loadSavedQueries();
      loadPinnedInsights();
      loadConversations();
    }
  }, [isOpen, isFullPage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamText]);

  // Load items from API
  const loadReports = async () => {
    try {
      const res = await api.get("/api/copilot/reports");
      setReports(res.data);
    } catch (err) {
      console.error("Failed to load reports ledger", err);
    }
  };

  const loadSavedQueries = async () => {
    try {
      const res = await api.get("/api/copilot/saved-queries");
      setSavedQueries(res.data);
    } catch (err) {
      console.error("Failed to load saved queries", err);
    }
  };

  const loadPinnedInsights = async () => {
    try {
      const res = await api.get("/api/copilot/pinned-insights");
      setPinnedInsights(res.data);
    } catch (err) {
      console.error("Failed to load pinned insights", err);
    }
  };

  const loadConversations = async () => {
    try {
      const res = await api.get("/api/copilot/conversations");
      if (res.data.length > 0 && !conversationId) {
        // Load latest conversation history
        const latest = res.data[0];
        setConversationId(latest.conversation_id);
        const mapped = latest.messages.map((m: any) => ({
          id: m.id.toString(),
          role: m.role,
          content: m.content,
          created_at: m.created_at
        }));
        setMessages(mapped);
      }
    } catch (err) {
      console.error("Failed to load conversation history", err);
    }
  };

  // Drag resizer handler
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  const handleMouseMove = (e: MouseEvent) => {
    const newWidth = window.innerWidth - e.clientX;
    if (newWidth >= 340 && newWidth <= 800) {
      setWidth(newWidth);
    }
  };

  const handleMouseUp = () => {
    document.removeEventListener("mousemove", handleMouseMove);
    document.removeEventListener("mouseup", handleMouseUp);
  };

  // Send message using Streaming POST SSE response
  const handleSendMessage = async (textToSend: string) => {
    const text = textToSend.trim();
    if (!text) return;

    setMessages((prev) => [
      ...prev,
      { id: `user_${Date.now()}`, role: "user", content: text, created_at: new Date().toISOString() }
    ]);
    setInputMessage("");
    setLoading(true);
    setStreamText("");

    try {
      // Direct stream reader from API using fetch
      const token = localStorage.getItem("sentinel_access_token");
      const res = await fetch(`http://localhost:8000/api/copilot/chat?stream=true`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": token ? `Bearer ${token}` : ""
        },
        body: JSON.stringify({
          message: text,
          conversation_id: conversationId || undefined
        })
      });

      if (!res.ok) {
        throw new Error("Failed to initialize SSE reader");
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let completedText = "";
      let newConvId = conversationId;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunkStr = decoder.decode(value);
          const lines = chunkStr.split("\n");

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.substring(6));
                if (data.type === "meta") {
                  newConvId = data.conversation_id;
                  setConversationId(newConvId);
                } else if (data.type === "chunk") {
                  completedText += data.text;
                  setStreamText(completedText);
                } else if (data.type === "done") {
                  break;
                }
              } catch (e) {
                // partial chunk parsing error, safely bypass
              }
            }
          }
        }
      }

      // Commit full streaming response back into messages state
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant_${Date.now()}`,
          role: "assistant",
          content: completedText || "Telemetric audit completed successfully.",
          created_at: new Date().toISOString()
        }
      ]);
      setStreamText("");
      loadReports(); // reload reports in case query generated a report
    } catch (err) {
      console.error("Stream execution error, falling back to REST", err);
      // Fallback normal post request
      try {
        const res = await api.post("/api/copilot/chat", {
          message: text,
          conversation_id: conversationId || undefined
        });
        setConversationId(res.data.conversation_id);
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.message_id,
            role: "assistant",
            content: res.data.content,
            created_at: res.data.created_at,
            response_structured: res.data.response_structured
          }
        ]);
      } catch (restErr) {
        console.error("REST call failed", restErr);
        setMessages((prev) => [
          ...prev,
          {
            id: `error_${Date.now()}`,
            role: "assistant",
            content: "### System Error\nConnection timed out. Adaptive security database firewall blocked transmission.",
            created_at: new Date().toISOString()
          }
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  // Generate Report
  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const res = await api.post("/api/copilot/report", {
        title: `${reportType} Security Audit Briefing`,
        target_audience: reportAudience,
        report_type: reportType,
        summary: `Target audit summary generated automatically for ${reportAudience}`,
        content: ""
      });
      setReports((prev) => [res.data, ...prev]);
      setActiveReport(res.data);
    } catch (err) {
      console.error("Failed to generate report", err);
    } finally {
      setGeneratingReport(false);
    }
  };

  // Save Natural Language query to saved queries
  const handleSaveQuery = async (queryText: string) => {
    try {
      await api.post("/api/copilot/saved-queries", {
        query_text: queryText,
        title: queryText.substring(0, 30) + (queryText.length > 30 ? "..." : "")
      });
      loadSavedQueries();
      alert("Search Query Bookmarked successfully.");
    } catch (err) {
      console.error("Failed to save query", err);
    }
  };

  // Pin message response to pinned insights
  const handlePinInsight = async (msg: Message) => {
    try {
      await api.post("/api/copilot/pinned-insights", {
        title: `Pinned Insight: ${msg.content.substring(0, 40)}...`,
        insight_type: "Threat Assessment",
        content: msg.content
      });
      loadPinnedInsights();
      alert("Insight Pinned to operational ledger.");
    } catch (err) {
      console.error("Failed to pin insight", err);
    }
  };

  // TTS Voice Synthesis
  const handleSpeak = (text: string, msgId: string) => {
    if (!synthRef.current) return;

    if (synthRef.current.speaking) {
      synthRef.current.cancel();
      if (speakingMsgId === msgId) {
        setSpeakingMsgId(null);
        return;
      }
    }

    // Clean markdown characters from synthesis voice
    const cleanText = text
      .replace(/###/g, "")
      .replace(/\*\*/g, "")
      .replace(/\|/g, "")
      .replace(/-/g, "")
      .replace(/`+/g, "");

    const utterance = new SpeechSynthesisUtterance(cleanText.substring(0, 400) + "...");
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);

    setSpeakingMsgId(msgId);
    synthRef.current.speak(utterance);
  };

  // Copy Clipboard Response
  const handleCopyToClipboard = (text: string, msgId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 2000);
  };

  // Custom regex-based Markdown Renderer for premium table formatting
  const renderMarkdown = (text: string) => {
    const lines = text.split("\n");
    const elements: React.ReactNode[] = [];
    let keyIndex = 0;

    let inTable = false;
    let tableHeaders: string[] = [];
    let tableRows: string[][] = [];

    let inCode = false;
    let codeBlockText = "";

    const flushTable = () => {
      if (tableHeaders.length > 0 || tableRows.length > 0) {
        elements.push(
          <div key={`table_${keyIndex++}`} className="my-3 overflow-x-auto border border-slate-800/80 bg-slate-950/80 rounded font-mono text-[9px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                  {tableHeaders.map((h, i) => (
                    <th key={i} className="p-2 font-bold uppercase tracking-wider">{h.trim()}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {tableRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/35 transition-colors">
                    {row.map((cell, cidx) => (
                      <td key={cidx} className="p-2 text-slate-300 font-semibold">{cell.trim().replace(/\*\*/g, "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      tableHeaders = [];
      tableRows = [];
      inTable = false;
    };

    const flushCode = () => {
      elements.push(
        <pre key={`code_${keyIndex++}`} className="p-3 bg-slate-950 border border-slate-850 rounded text-[9.5px] font-mono text-cyan-400 my-2 overflow-x-auto select-all shadow-inner">
          <code>{codeBlockText}</code>
        </pre>
      );
      codeBlockText = "";
      inCode = false;
    };

    for (let line of lines) {
      // 1. Code blocks
      if (line.trim().startsWith("```")) {
        if (inCode) {
          flushCode();
        } else {
          inCode = true;
        }
        continue;
      }

      if (inCode) {
        codeBlockText += line + "\n";
        continue;
      }

      // 2. Tables
      if (line.trim().startsWith("|")) {
        inTable = true;
        const cells = line.split("|").filter((_, i, arr) => i > 0 && i < arr.length - 1);
        
        // Skip markdown table dividers like |---|---|
        if (line.includes("---")) {
          continue;
        }

        if (tableHeaders.length === 0) {
          tableHeaders = cells;
        } else {
          tableRows.push(cells);
        }
        continue;
      } else if (inTable) {
        flushTable();
      }

      // 3. Headings
      if (line.trim().startsWith("###")) {
        elements.push(
          <h4 key={keyIndex++} className="text-[10px] font-bold text-blue-400 uppercase tracking-widest mt-4 mb-2 flex items-center gap-1.5 border-b border-slate-900/80 pb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-sm shadow-blue-500/50"></span>
            {line.replace("###", "").trim()}
          </h4>
        );
        continue;
      }

      if (line.trim().startsWith("##")) {
        elements.push(
          <h3 key={keyIndex++} className="text-xs font-bold text-white uppercase tracking-widest mt-5 mb-2.5 flex items-center gap-2 border-b border-slate-800 pb-1">
            <Cpu className="w-3.5 h-3.5 text-blue-500" />
            {line.replace("##", "").trim()}
          </h3>
        );
        continue;
      }

      if (line.trim().startsWith("#")) {
        elements.push(
          <h2 key={keyIndex++} className="text-sm font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 uppercase tracking-widest mt-6 mb-3 flex items-center gap-2.5">
            <Brain className="w-4 h-4 text-indigo-500 animate-pulse" />
            {line.replace("#", "").trim()}
          </h2>
        );
        continue;
      }

      // 4. Bullets
      if (line.trim().startsWith("-")) {
        elements.push(
          <div key={keyIndex++} className="flex items-start gap-2 text-[9.5px] text-slate-300 my-1 font-semibold uppercase leading-relaxed">
            <div className="w-1 h-1 rounded-full bg-blue-400 mt-1.5 shrink-0" />
            <span>{line.substring(1).trim().replace(/\*\*/g, "")}</span>
          </div>
        );
        continue;
      }

      // 5. Divider
      if (line.trim() === "---") {
        elements.push(<hr key={keyIndex++} className="border-slate-900 my-3" />);
        continue;
      }

      // 6. Normal paragraph
      if (line.trim()) {
        elements.push(
          <p key={keyIndex++} className="text-[9.5px] text-slate-300 font-medium leading-relaxed my-1.5 uppercase">
            {line.replace(/\*\*/g, "")}
          </p>
        );
      }
    }

    if (inTable) flushTable();
    if (inCode) flushCode();

    return elements;
  };

  const clearConversation = async () => {
    if (!conversationId) return;
    if (confirm("Clear current Copilot intelligence thread?")) {
      try {
        await api.delete(`/api/copilot/conversations/${conversationId}`);
        setMessages([]);
        setConversationId(null);
      } catch (err) {
        console.error("Failed to delete thread", err);
      }
    }
  };

  // JSX Layout Switcher: Full Screen vs Floating Drawer
  const chatUI = (
    <div className="flex flex-col h-full bg-[#070b14]/90 backdrop-blur-xl text-slate-200 border-l border-slate-900/80 relative select-none">
      
      {/* Resizable drag bar - only on overlay mode */}
      {!isFullPage && (
        <div
          ref={resizerRef}
          onMouseDown={handleMouseDown}
          className="absolute top-0 left-0 w-[5px] h-full cursor-ew-resize bg-slate-900/50 hover:bg-blue-500/40 transition-all z-50 flex items-center justify-center group"
          title="Drag border to resize Copilot console"
        >
          <div className="w-[1px] h-8 bg-slate-700 group-hover:bg-blue-400 transition-colors"></div>
        </div>
      )}

      {/* Main Header */}
      <header className="h-14 border-b border-slate-900/80 bg-slate-950/70 flex items-center justify-between px-4 shrink-0 relative z-10 select-none">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-gradient-to-tr from-blue-600/20 to-purple-600/10 border border-blue-500/20 flex items-center justify-center shadow-lg shadow-blue-500/10">
            <Brain className="w-4 h-4 text-blue-400 animate-pulse" />
          </div>
          <div>
            <span className="font-mono-security text-[10.5px] font-bold text-white uppercase tracking-widest block">AI Security Copilot</span>
            <span className="text-[7.5px] font-mono-security text-slate-500 uppercase tracking-widest block">Insider threat triage node // live bank telemetry</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conversationId && (
            <button
              onClick={clearConversation}
              className="p-1 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 text-rose-500/70 hover:text-rose-400 rounded transition-all cursor-pointer font-mono-security text-[8px]"
              title="Clear Thread"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {!isFullPage && (
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 hover:bg-slate-900 border border-transparent hover:border-slate-800 text-slate-400 hover:text-white rounded transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Tabs list */}
      <div className="h-9 border-b border-slate-900/50 bg-slate-950/20 flex px-4 items-center shrink-0 font-mono-security text-[9.5px]">
        {[
          { id: "chat", label: "Intelligence Chat", icon: MessageSquare },
          { id: "reports", label: "Executive Reports", icon: FileText },
          { id: "queries", label: "Saved Queries", icon: Bookmark },
          { id: "insights", label: "Pinned Insights", icon: Pin }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-1.5 px-3 py-1.5 border-b-2 font-bold uppercase transition-all cursor-pointer ${
                isActive 
                  ? "border-blue-500 text-blue-400 bg-blue-500/5" 
                  : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* View Switchboard */}
      <div className="flex-1 overflow-hidden relative">
        
        {/* 1. CHAT WORKSPACE */}
        {activeTab === "chat" && (
          <div className="h-full flex flex-col justify-between overflow-hidden">
            {/* Messages box */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 select-text scrollbar-premium">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col justify-center items-center p-6 text-center select-none">
                  <Brain className="w-12 h-12 text-slate-800 animate-pulse mb-3" />
                  <h4 className="font-mono-security text-[10px] font-bold text-slate-400 uppercase tracking-widest">Awaiting SOC Investigator Query</h4>
                  <p className="text-[7.5px] font-mono-security text-slate-650 uppercase tracking-widest mt-1.5 max-w-[280px]">
                    Query real-time database schemas regarding employee risk scores, behaviour drifts, location alerts, or exfiltration timelines.
                  </p>

                  {/* suggestedprompts */}
                  <div className="mt-6 w-full max-w-[340px] text-left">
                    <span className="text-[7px] text-slate-600 uppercase font-bold tracking-wider block mb-2">QUICK SUGGESTIONS:</span>
                    <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {suggestedPrompts.map((p, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleSendMessage(p)}
                          className="w-full text-left px-2.5 py-1.5 bg-slate-950/60 hover:bg-slate-900 border border-slate-900 hover:border-slate-800/80 rounded font-mono-security text-[8px] text-slate-400 hover:text-blue-400 uppercase transition-all cursor-pointer truncate"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 font-mono-security select-text">
                  {messages.map((msg) => {
                    const isUser = msg.role === "user";
                    return (
                      <div
                        key={msg.id}
                        className={`flex gap-3 items-start ${isUser ? "justify-end" : "justify-start"}`}
                      >
                        {!isUser && (
                          <div className="w-7 h-7 rounded bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0 select-none">
                            <Cpu className="w-3.5 h-3.5" />
                          </div>
                        )}
                        
                        <div className={`p-3.5 rounded border max-w-[85%] relative group ${
                          isUser
                            ? "bg-blue-950/20 border-blue-500/20 text-blue-100 rounded-tr-none"
                            : "bg-slate-950/40 border-slate-900 text-slate-300 rounded-tl-none shadow-md shadow-slate-950/30"
                        }`}>
                          <div className="flex justify-between items-center gap-4 text-[7px] text-slate-500 mb-1 select-none">
                            <span className="font-bold uppercase tracking-wider">{isUser ? "Investigator Analyst" : "SentinelAI Agent"}</span>
                            <span>{new Date(msg.created_at).toLocaleTimeString()}</span>
                          </div>
                          
                          <div className="space-y-1.5 select-text overflow-hidden">
                            {renderMarkdown(msg.content)}
                          </div>

                          {/* Float utilities for assistant answers */}
                          {!isUser && (
                            <div className="flex gap-1.5 border-t border-slate-900/60 pt-2 mt-2 opacity-0 group-hover:opacity-100 transition-opacity select-none justify-end">
                              <button
                                onClick={() => handleCopyToClipboard(msg.content, msg.id)}
                                className="p-1 hover:bg-slate-900 rounded border border-transparent hover:border-slate-800 text-slate-500 hover:text-slate-300 transition-all cursor-pointer font-bold uppercase text-[7px] flex items-center gap-1"
                              >
                                {copiedMsgId === msg.id ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                                {copiedMsgId === msg.id ? "Copied" : "Copy"}
                              </button>
                              
                              <button
                                onClick={() => handleSpeak(msg.content, msg.id)}
                                className={`p-1 hover:bg-slate-900 rounded border border-transparent hover:border-slate-800 transition-all cursor-pointer font-bold uppercase text-[7px] flex items-center gap-1 ${speakingMsgId === msg.id ? "text-amber-400" : "text-slate-500 hover:text-slate-300"}`}
                              >
                                {speakingMsgId === msg.id ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                                {speakingMsgId === msg.id ? "Stop" : "Read Summary"}
                              </button>

                              <button
                                onClick={() => handlePinInsight(msg)}
                                className="p-1 hover:bg-slate-900 rounded border border-transparent hover:border-slate-800 text-slate-500 hover:text-slate-300 transition-all cursor-pointer font-bold uppercase text-[7px] flex items-center gap-1"
                              >
                                <Pin className="w-2.5 h-2.5" />
                                Pin
                              </button>

                              <button
                                onClick={() => handleSaveQuery(messages.find(m => m.role === "user")?.content || "")}
                                className="p-1 hover:bg-slate-900 rounded border border-transparent hover:border-slate-800 text-slate-500 hover:text-slate-300 transition-all cursor-pointer font-bold uppercase text-[7px] flex items-center gap-1"
                              >
                                <Bookmark className="w-2.5 h-2.5" />
                                Save Query
                              </button>
                            </div>
                          )}
                        </div>

                        {isUser && (
                          <div className="w-7 h-7 rounded bg-slate-900 border border-slate-850 flex items-center justify-center text-slate-400 shrink-0 select-none">
                            <User className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Render SSE streaming chunk content dynamically */}
                  {streamText && (
                    <div className="flex gap-3 items-start justify-start">
                      <div className="w-7 h-7 rounded bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0 animate-pulse">
                        <Cpu className="w-3.5 h-3.5" />
                      </div>
                      <div className="p-3.5 rounded border border-slate-900 bg-slate-950/40 text-slate-300 rounded-tl-none max-w-[85%]">
                        <div className="text-[7px] text-slate-500 mb-1 flex items-center gap-1 select-none">
                          <span className="font-bold uppercase tracking-wider">AI Streaming Feed...</span>
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 pulse-dot"></span>
                        </div>
                        <div className="space-y-1.5 select-text overflow-hidden">
                          {renderMarkdown(streamText)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Form console */}
            <div className="p-3 border-t border-slate-900 bg-slate-950/30 flex flex-col gap-2 shrink-0 select-none">
              
              {/* quick prompts chip row */}
              {messages.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto py-1 scrollbar-none select-none">
                  {suggestedPrompts.slice(0, 5).map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(p)}
                      className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 border border-slate-900 hover:border-slate-850 rounded-full font-mono-security text-[7.5px] text-slate-550 hover:text-blue-400 uppercase transition-all whitespace-nowrap cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage(inputMessage);
                }}
                className="flex items-center gap-2 bg-slate-950 border border-slate-900 rounded p-1"
              >
                {/* Visual waveform placeholder for voice ready state */}
                <button
                  type="button"
                  onClick={() => {
                    setVoiceActive(!voiceActive);
                    if (!voiceActive) {
                      alert("[VOICE COMMAND HANDSHAKE ESTABLISHED: speak inside mic to process voice queries]");
                    }
                  }}
                  className={`p-2 rounded hover:bg-slate-900 border border-transparent transition-all cursor-pointer relative shrink-0 ${voiceActive ? "text-rose-400 border-rose-500/20 bg-rose-500/5 animate-pulse" : "text-slate-500 hover:text-slate-300"}`}
                  title="Voice Ready Mic Handshake"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {voiceActive && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-rose-500 rounded-full animate-ping"></span>
                  )}
                </button>

                <input
                  type="text"
                  placeholder={voiceActive ? "[LISTENING FOR SECURITY VOICE CMD...]" : "ASK COPILOT REGARDING SECURITY TELEMETRY..."}
                  className="bg-transparent border-none focus:outline-none focus:ring-0 text-slate-200 text-[10px] font-mono-security placeholder-slate-650 w-full px-2"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  disabled={loading}
                />

                <button
                  type="submit"
                  disabled={loading || !inputMessage.trim()}
                  className={`p-2 rounded border transition-all shrink-0 cursor-pointer ${
                    inputMessage.trim() && !loading
                      ? "bg-blue-500/10 border-blue-500/30 text-blue-400 hover:bg-blue-500/20"
                      : "bg-slate-950 border-slate-900 text-slate-700"
                  }`}
                >
                  {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 2. REPORTS WORKSPACE */}
        {activeTab === "reports" && (
          <div className="h-full flex relative overflow-hidden font-mono-security text-[10px] p-4 gap-4 select-text">
            
            {/* Controls panel */}
            <div className="w-48 flex flex-col gap-4 border-r border-slate-900 pr-4 shrink-0 select-none">
              <span className="text-[8px] text-slate-500 uppercase font-bold tracking-widest block">REPORT GENERATOR</span>
              
              <div className="space-y-1">
                <label className="text-[7.5px] text-slate-500 uppercase block font-bold">Audience</label>
                <select
                  value={reportAudience}
                  onChange={(e) => setReportAudience(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-900 rounded p-1.5 text-slate-300 text-[9px] focus:outline-none focus:border-slate-800"
                >
                  <option value="SOC Analyst">SOC Analyst</option>
                  <option value="Manager">Manager</option>
                  <option value="CISO">CISO</option>
                  <option value="CEO">CEO</option>
                  <option value="Board Members">Board Members</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[7.5px] text-slate-500 uppercase block font-bold">Scope Type</label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-900 rounded p-1.5 text-slate-300 text-[9px] focus:outline-none focus:border-slate-800"
                >
                  <option value="Daily">Daily Summary</option>
                  <option value="Weekly">Weekly Summary</option>
                  <option value="Incident">Incident Report</option>
                  <option value="Behaviour">Behaviour Drift</option>
                  <option value="Risk">Risk Assessment</option>
                  <option value="Executive">Executive Summary</option>
                </select>
              </div>

              <button
                onClick={handleGenerateReport}
                disabled={generatingReport}
                className="w-full py-2 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/35 text-blue-400 font-bold uppercase rounded cursor-pointer transition-all text-center flex items-center justify-center gap-1.5"
              >
                {generatingReport ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Compiling...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Build Report</span>
                  </>
                )}
              </button>

              <hr className="border-slate-900" />
              
              <span className="text-[8px] text-slate-650 uppercase font-bold tracking-widest block mt-2">REPORT ARCHIVE</span>
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-56">
                {reports.length === 0 ? (
                  <div className="text-center text-slate-600 py-6 uppercase text-[8px]">Empty archive</div>
                ) : (
                  reports.map((rep) => (
                    <button
                      key={rep.id}
                      onClick={() => setActiveReport(rep)}
                      className={`w-full text-left p-2 border rounded font-mono-security text-[8.5px] uppercase transition-all cursor-pointer block ${activeReport?.id === rep.id ? "bg-blue-950/20 border-blue-500/25 text-blue-400" : "bg-slate-950/40 border-slate-900 text-slate-500 hover:text-slate-300 hover:border-slate-850"}`}
                    >
                      <span className="font-bold block truncate">{rep.title}</span>
                      <span className="text-[7.5px] text-slate-600 block mt-0.5">{rep.report_id} · {formatDateTimeIST(rep.created_at).split(" ")[0]}</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Display viewer sheet */}
            <div className="flex-1 overflow-y-auto bg-slate-950/40 border border-slate-900 rounded p-5 relative select-text scrollbar-premium flex flex-col justify-between">
              {activeReport ? (
                <div className="space-y-4 printable-sheet relative">
                  
                  {/* Action controls header */}
                  <div className="absolute top-0 right-0 select-none flex gap-2">
                    <button
                      onClick={() => window.print()}
                      className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 border border-slate-850 hover:border-slate-700 text-slate-400 hover:text-white rounded font-bold uppercase text-[7.5px] flex items-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" />
                      Print PDF ready
                    </button>
                  </div>

                  <div className="space-y-3 font-mono-security uppercase select-text mt-8 border-b border-slate-900 pb-3">
                    <span className="text-[7.5px] bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded font-bold uppercase inline-block">
                      {activeReport.report_type} SEC Audit Report
                    </span>
                    <h2 className="text-sm font-bold text-white tracking-widest">{activeReport.title}</h2>
                    <div className="text-[8px] text-slate-500 grid grid-cols-2 gap-1 max-w-sm">
                      <div>REPORT ID: <span className="text-slate-300 font-bold">{activeReport.report_id}</span></div>
                      <div>AUDIENCE GROUP: <span className="text-slate-300 font-bold">{activeReport.target_audience}</span></div>
                      <div>COMPILED ON: <span className="text-slate-300 font-bold">{formatDateTimeIST(activeReport.created_at)}</span></div>
                      <div>SYSTEM STATUS: <span className="text-emerald-400 font-bold">VERIFIED</span></div>
                    </div>
                  </div>

                  {/* Body markdown */}
                  <div className="text-[10px] text-slate-300 leading-relaxed uppercase space-y-3 select-text select-all">
                    {renderMarkdown(activeReport.content)}
                  </div>
                </div>
              ) : (
                <div className="h-full flex flex-col justify-center items-center text-center select-none text-slate-650">
                  <FileText className="w-10 h-10 mb-2 opacity-25" />
                  <span className="uppercase text-[9px] font-bold">No generated report active</span>
                  <span className="text-[7px] max-w-[200px] block mt-1 uppercase text-slate-700">Compile a new report or select one from the archive</span>
                </div>
              )}
            </div>

          </div>
        )}

        {/* 3. SAVED QUERIES WORKSPACE */}
        {activeTab === "queries" && (
          <div className="h-full p-4 overflow-y-auto space-y-3 font-mono-security text-[10px] select-none scrollbar-premium">
            <span className="text-[8px] text-slate-650 uppercase font-bold tracking-widest block mb-2">BOOKMARKED SEARCH QUERIES</span>
            {savedQueries.length === 0 ? (
              <div className="py-20 text-center text-slate-600 uppercase text-[9px]">No queries bookmarked yet</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {savedQueries.map((q) => (
                  <div
                    key={q.id}
                    onClick={() => {
                      setActiveTab("chat");
                      handleSendMessage(q.query_text);
                    }}
                    className="p-3 bg-slate-950/60 rounded border border-slate-900 hover:border-blue-500/25 transition-all hover:bg-slate-900/10 cursor-pointer flex justify-between items-center group text-left"
                  >
                    <div>
                      <div className="font-bold text-slate-300 group-hover:text-blue-400 truncate max-w-[260px] uppercase">{q.title}</div>
                      <div className="text-[7.5px] text-slate-650 truncate max-w-[280px] mt-0.5 font-bold uppercase">{q.query_text}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-650 group-hover:text-blue-400 transition-colors" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. PINNED INSIGHTS WORKSPACE */}
        {activeTab === "insights" && (
          <div className="h-full p-4 overflow-y-auto space-y-3 font-mono-security text-[10px] select-text scrollbar-premium">
            <span className="text-[8px] text-slate-650 uppercase font-bold tracking-widest block mb-2 select-none">PINNED INSIGHTS LEDGER</span>
            {pinnedInsights.length === 0 ? (
              <div className="py-20 text-center text-slate-650 uppercase text-[9px] select-none">No insights pinned yet</div>
            ) : (
              <div className="space-y-3">
                {pinnedInsights.map((ins) => (
                  <div
                    key={ins.id}
                    className="p-4 bg-slate-950/60 border border-slate-900 rounded space-y-2 select-text"
                  >
                    <div className="flex justify-between items-center border-b border-slate-900/60 pb-1.5 select-none">
                      <span className="font-bold text-white uppercase">{ins.title}</span>
                      <span className="px-1.5 py-0.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 font-bold uppercase text-[7px] rounded">
                        {ins.insight_type}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-350 leading-relaxed uppercase">
                      {renderMarkdown(ins.content)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );

  // Return logic: Full page renders directly, floating drawer renders FAB + drawer
  if (isFullPage) {
    return (
      <div className="h-[75vh] border border-slate-900 rounded-lg overflow-hidden glass-panel">
        {chatUI}
      </div>
    );
  }

  return (
    <>
      {/* Floating Action Button (FAB) Trigger */}
      <div className="fixed bottom-12 right-6 z-[999] select-none">
        <motion.button
          onClick={() => setIsOpen(!isOpen)}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className={`w-11 w-11 h-11 rounded-full flex items-center justify-center border shadow-xl cursor-pointer transition-all ${
            isOpen
              ? "bg-slate-900 border-slate-800 text-rose-500 shadow-rose-500/10"
              : "bg-gradient-to-tr from-blue-600 to-indigo-600 border-blue-500/30 text-white shadow-blue-500/25"
          }`}
          style={{ width: "44px", height: "44px" }}
        >
          {isOpen ? <X className="w-5 h-5" /> : <Brain className="w-5 h-5 animate-pulse" />}
        </motion.button>
      </div>

      {/* Floating resizable Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ x: "100%", opacity: 0.8 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0.8 }}
            transition={{ type: "tween", duration: 0.25 }}
            className="fixed top-0 right-0 h-full z-[998] shadow-2xl border-l border-slate-900/80"
            style={{ width: `${width}px` }}
          >
            {chatUI}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
