import React, { useState } from "react";
import { MapPin, ShieldAlert, Users, Radio } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface BranchData {
  id: string;
  name: string;
  code: string;
  x: number; // Percent on SVG canvas
  y: number;
  threatLevel: "Safe" | "Moderate" | "Elevated" | "High" | "Critical";
  activeIncidents: number;
  onlineStaff: number;
}

export const IndiaBranchMap: React.FC = () => {
  const [hoveredBranch, setHoveredBranch] = useState<BranchData | null>(null);

  const branches: BranchData[] = [
    { id: "br1", name: "New Delhi Branch HQ", code: "DEL-HQ", x: 45, y: 28, threatLevel: "Elevated", activeIncidents: 1, onlineStaff: 18 },
    { id: "br2", name: "Mumbai Treasury Hub", code: "BOM-HQ", x: 28, y: 55, threatLevel: "Critical", activeIncidents: 4, onlineStaff: 25 },
    { id: "br3", name: "Kolkata Clearing Office", code: "CCU-HQ", x: 74, y: 44, threatLevel: "Safe", activeIncidents: 0, onlineStaff: 12 },
    { id: "br4", name: "Bengaluru Dev Center", code: "BLR-DEV", x: 42, y: 76, threatLevel: "Moderate", activeIncidents: 0, onlineStaff: 22 },
    { id: "br5", name: "Chennai Admin Center", code: "MAA-HQ", x: 48, y: 81, threatLevel: "High", activeIncidents: 2, onlineStaff: 15 }
  ];



  const getPulsingRingClass = (level: string) => {
    switch (level) {
      case "Critical": return "border-rose-500/40 bg-rose-500/10 ring-rose-500/20";
      case "High": return "border-orange-500/40 bg-orange-500/10 ring-orange-500/20";
      case "Elevated": return "border-amber-500/40 bg-amber-500/10 ring-amber-500/20";
      case "Moderate": return "border-yellow-500/40 bg-yellow-500/10 ring-yellow-500/20";
      default: return "border-emerald-500/40 bg-emerald-500/10 ring-emerald-500/20";
    }
  };

  return (
    <div className="relative glass-panel rounded-lg p-5 border border-slate-800/80 flex flex-col h-[380px] overflow-hidden">
      
      {/* Header Info */}
      <div className="flex justify-between items-start mb-2 relative z-10">
        <div>
          <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono-security flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-blue-400 animate-pulse" /> Live Regional Branch Threat Ledger
          </h3>
          <span className="text-[8px] text-slate-500 font-mono-security uppercase">
            Interactive GIS Nodes Map // India HQ Networks
          </span>
        </div>
        <span className="px-1.5 py-0.5 border border-blue-500/20 bg-blue-500/5 text-blue-400 font-mono-security text-[8px] rounded uppercase">
          5 ACTIVE HUBS
        </span>
      </div>

      {/* Vector GIS Map Sandbox */}
      <div className="flex-1 relative flex items-center justify-center bg-slate-950/20 border border-slate-900/50 rounded-md">
        
        {/* Minimal Cyberpunk grid matrix backdrop */}
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.03] pointer-events-none"></div>

        {/* Inline Vector outline of India Map */}
        <svg 
          viewBox="0 0 100 100" 
          className="w-full h-full max-h-[300px] select-none text-slate-800/40 stroke-slate-800/80 fill-slate-950/40 stroke-[0.3]"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Schematic simplified path matching general shape of India */}
          <path d="M 45 10 L 48 18 L 52 16 L 50 25 L 53 23 L 52 28 L 58 29 L 55 35 L 59 36 L 68 33 L 73 34 L 70 38 L 78 40 L 76 43 L 83 45 L 88 43 L 84 50 L 76 49 L 75 56 L 68 57 L 61 65 L 58 72 L 53 82 L 50 88 L 47 88 L 46 84 L 41 73 L 34 68 L 30 65 L 23 60 L 20 55 L 26 53 L 29 48 L 35 46 L 33 43 L 38 41 L 32 37 L 34 32 L 39 30 L 41 24 L 38 18 Z" />
        </svg>

        {/* Pulse Indicators Overlaid */}
        {branches.map((br) => {
          const pulsingRing = getPulsingRingClass(br.threatLevel);

          return (
            <div
              key={br.id}
              style={{ left: `${br.x}%`, top: `${br.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer z-20 group"
              onMouseEnter={() => setHoveredBranch(br)}
              onMouseLeave={() => setHoveredBranch(null)}
            >
              {/* Outer pulsing ring */}
              <div className={`w-8 h-8 rounded-full border absolute -translate-x-1/2 -translate-y-1/2 left-1/2 top-1/2 animate-ping opacity-60 ${pulsingRing}`}></div>
              
              {/* Inner core pointer dot */}
              <div className={`w-3.5 h-3.5 rounded-full border border-slate-900 absolute -translate-x-1/2 -translate-y-1/2 left-1/2 top-1/2 flex items-center justify-center transition-all ${
                br.threatLevel === "Critical" ? "bg-rose-500 shadow-md shadow-rose-500/50" : 
                br.threatLevel === "High" ? "bg-orange-500 shadow-md shadow-orange-500/50" : 
                br.threatLevel === "Elevated" ? "bg-amber-500" :
                br.threatLevel === "Moderate" ? "bg-yellow-500" : "bg-emerald-500"
              } group-hover:scale-125`}>
                <MapPin className="w-2 h-2 text-slate-950 font-bold" />
              </div>
            </div>
          );
        })}

        {/* Tooltip Overlay popup */}
        <AnimatePresence>
          {hoveredBranch && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.1 }}
              className="absolute bottom-4 left-4 right-4 glass-panel border border-slate-800 p-3 rounded font-mono-security text-[10px] space-y-2 z-30"
            >
              <div className="flex justify-between items-center border-b border-slate-900 pb-1.5">
                <span className="font-bold text-white uppercase">{hoveredBranch.name}</span>
                <span className="text-[8px] text-slate-500 font-semibold">{hoveredBranch.code}</span>
              </div>
              
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <span className="text-slate-500 block text-[8px] uppercase">THREAT RATIO</span>
                  <span className={`font-bold uppercase ${
                    hoveredBranch.threatLevel === "Critical" ? "text-rose-400" :
                    hoveredBranch.threatLevel === "High" ? "text-orange-400" :
                    hoveredBranch.threatLevel === "Elevated" ? "text-amber-400" :
                    hoveredBranch.threatLevel === "Moderate" ? "text-yellow-400" : "text-emerald-400"
                  }`}>
                    {hoveredBranch.threatLevel}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[8px] uppercase">ACTIVE ALERTS</span>
                  <span className="font-bold text-white flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-500" /> {hoveredBranch.activeIncidents} OPEN
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[8px] uppercase">ONLINE STAFF</span>
                  <span className="font-bold text-blue-400 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-blue-400" /> {hoveredBranch.onlineStaff} NODES
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
};
