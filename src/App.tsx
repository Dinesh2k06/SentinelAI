import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { Login } from "./pages/Login";
import { OTPVerify } from "./pages/OTPVerify";
import { ForgotPassword } from "./pages/ForgotPassword";
import { SessionTimeout } from "./pages/SessionTimeout";
import { Dashboard } from "./pages/Dashboard";
import { Loader2 } from "lucide-react";

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading, isSessionTimedOut, otpRequired } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col items-center justify-center font-mono-security text-blue-500 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <span className="text-xs uppercase tracking-widest text-blue-400">INITIALIZING COMPLIANCE HANDSHAKE...</span>
      </div>
    );
  }

  if (isSessionTimedOut) {
    return <Navigate to="/session-timeout" replace />;
  }

  if (otpRequired) {
    return <Navigate to="/otp-verify" replace />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  const { isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col items-center justify-center font-mono-security text-blue-500 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <span className="text-xs uppercase tracking-widest text-blue-400">INITIALIZING COMPLIANCE HANDSHAKE...</span>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/otp-verify" element={<OTPVerify />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/session-timeout" element={<SessionTimeout />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      {/* Catch-all redirecting to secure landing zone */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};
export default App;
