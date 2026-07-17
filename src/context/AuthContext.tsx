import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { api } from "../utils/api";
import { getDeviceFingerprint, getDeviceName } from "../utils/fingerprint";

export interface EmployeeProfile {
  id: number;
  user_id: number;
  name: string;
  department: string;
  role: string;
  employee_id: string;
  avatar_url?: string;
}

export interface User {
  id: number;
  email: string;
  is_active: boolean;
  is_locked: boolean;
  password_changed_at: string;
  profile?: EmployeeProfile;
}

export interface Session {
  id: number;
  created_at: string;
  expires_at: string;
  user_agent?: string;
  ip_address?: string;
  is_active: boolean;
}

export interface TrustedDevice {
  id: number;
  device_fingerprint: string;
  trusted_name: string;
  trusted_at: string;
  last_used_at: string;
}

export interface AuditLog {
  id: number;
  email: string;
  event_type: string;
  status: string;
  details?: string;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionTimedOut: boolean;
  otpRequired: boolean;
  otpEmail: string | null;
  activeSessions: Session[];
  trustedDevices: TrustedDevice[];
  auditLogs: AuditLog[];
  login: (email: string, password: string) => Promise<{ requiresOtp: boolean }>;
  verifyOtp: (otpCode: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;
  terminateSession: (sessionId: number) => Promise<void>;
  revokeDevice: (deviceId: number) => Promise<void>;
  forgotPassword: (email: string) => Promise<string>;
  resetPassword: (email: string, code: string, newPass: string) => Promise<string>;
  loadDashboardData: () => Promise<void>;
  reauthenticate: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes inactivity timeout

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionTimedOut, setIsSessionTimedOut] = useState<boolean>(false);
  
  const [otpRequired, setOtpRequired] = useState<boolean>(false);
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  
  const [activeSessions, setActiveSessions] = useState<Session[]>([]);
  const [trustedDevices, setTrustedDevices] = useState<TrustedDevice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Local state to store credential fallback for locking/re-authenticating
  const [lastEmail, setLastEmail] = useState<string>("");

  // 1. Inactivity tracking
  const resetInactivityTimer = useCallback(() => {
    if (!isAuthenticated) return;
    
    // Clear existing timer
    const existingTimer = (window as any).sentinelInactivityTimer;
    if (existingTimer) clearTimeout(existingTimer);

    // Set new timer
    (window as any).sentinelInactivityTimer = setTimeout(() => {
      // Trigger local logout due to inactivity
      setIsSessionTimedOut(true);
      setIsAuthenticated(false);
      setUser(null);
      localStorage.removeItem("sentinel_access_token");
      localStorage.removeItem("sentinel_refresh_token");
      api.post("/api/auth/logout").catch(() => {});
    }, INACTIVITY_TIMEOUT_MS);
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      const events = ["mousemove", "keydown", "click", "scroll"];
      events.forEach((event) => window.addEventListener(event, resetInactivityTimer));
      resetInactivityTimer();

      return () => {
        events.forEach((event) => window.removeEventListener(event, resetInactivityTimer));
        const existingTimer = (window as any).sentinelInactivityTimer;
        if (existingTimer) clearTimeout(existingTimer);
      };
    }
  }, [isAuthenticated, resetInactivityTimer]);

  // 2. Fetch authenticated profile on startup
  const checkAuth = useCallback(async () => {
    const token = localStorage.getItem("sentinel_access_token");
    if (!token) {
      setIsLoading(false);
      return;
    }

    try {
      const res = await api.get("/api/auth/me");
      setUser(res.data);
      setIsAuthenticated(true);
      setLastEmail(res.data.email);
    } catch (err) {
      console.log("CheckAuth: Access token invalid or session expired on init", err);
      // api interceptor handles cleaning tokens
    } finally {
      setIsLoading(false);
    }
  }, []);

  // 3. Listen for token expiry interceptor events
  useEffect(() => {
    const handleSessionTimeout = () => {
      setIsSessionTimedOut(true);
      setUser(null);
      setIsAuthenticated(false);
    };
    
    window.addEventListener("sentinel-session-timeout", handleSessionTimeout);
    checkAuth();

    return () => {
      window.removeEventListener("sentinel-session-timeout", handleSessionTimeout);
    };
  }, [checkAuth]);

  // 4. API Operations
  const login = async (email: string, password: string) => {
    setIsLoading(true);
    setOtpRequired(false);
    setOtpEmail(null);

    const deviceFingerprint = await getDeviceFingerprint();
    const deviceName = getDeviceName();

    try {
      const res = await api.post("/api/auth/login", {
        email,
        password,
        device_fingerprint: deviceFingerprint,
        device_name: deviceName,
      });

      const data = res.data;
      setLastEmail(email);

      if (data.requires_otp) {
        setOtpRequired(true);
        setOtpEmail(data.otp_session_id);
        setIsLoading(false);
        return { requiresOtp: true };
      }

      // Session established immediately (device is already trusted)
      localStorage.setItem("sentinel_access_token", data.access_token);
      localStorage.setItem("sentinel_refresh_token", data.refresh_token);
      setUser(data.user);
      setIsAuthenticated(true);
      setIsSessionTimedOut(false);
      setIsLoading(false);
      return { requiresOtp: false };
    } catch (err: any) {
      setIsLoading(false);
      throw err.response?.data?.detail || "Authentication request failed";
    }
  };

  const verifyOtp = async (otpCode: string) => {
    setIsLoading(true);
    if (!lastEmail) {
      setIsLoading(false);
      throw new Error("No active credentials cached");
    }

    const deviceFingerprint = await getDeviceFingerprint();
    const deviceName = getDeviceName();

    try {
      const res = await api.post("/api/auth/verify-otp", {
        email: lastEmail,
        otp_code: otpCode,
        device_fingerprint: deviceFingerprint,
        device_name: deviceName,
      });

      const data = res.data;
      localStorage.setItem("sentinel_access_token", data.access_token);
      localStorage.setItem("sentinel_refresh_token", data.refresh_token);
      setUser(data.user);
      setIsAuthenticated(true);
      setOtpRequired(false);
      setOtpEmail(null);
      setIsSessionTimedOut(false);
      setIsLoading(false);
    } catch (err: any) {
      setIsLoading(false);
      throw err.response?.data?.detail || "OTP verification failed";
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await api.post("/api/auth/logout");
    } catch (err) {
      console.error("Logout: Error notifying server", err);
    } finally {
      localStorage.removeItem("sentinel_access_token");
      localStorage.removeItem("sentinel_refresh_token");
      setUser(null);
      setIsAuthenticated(false);
      setOtpRequired(false);
      setIsSessionTimedOut(false);
      setIsLoading(false);
    }
  };

  const logoutEverywhere = async () => {
    setIsLoading(true);
    try {
      await api.post("/api/auth/logout-everywhere");
    } catch (err) {
      console.error("LogoutEverywhere: Error notifying server", err);
    } finally {
      localStorage.removeItem("sentinel_access_token");
      localStorage.removeItem("sentinel_refresh_token");
      setUser(null);
      setIsAuthenticated(false);
      setOtpRequired(false);
      setIsSessionTimedOut(false);
      setIsLoading(false);
    }
  };

  const reauthenticate = async (password: string) => {
    setIsLoading(true);
    if (!lastEmail) {
      setIsLoading(false);
      throw new Error("No active user session identifier cached");
    }

    const deviceFingerprint = await getDeviceFingerprint();
    const deviceName = getDeviceName();

    try {
      const res = await api.post("/api/auth/login", {
        email: lastEmail,
        password,
        device_fingerprint: deviceFingerprint,
        device_name: deviceName,
      });

      const data = res.data;
      if (data.requires_otp) {
        setOtpRequired(true);
        setOtpEmail(data.otp_session_id);
        setIsSessionTimedOut(false);
        setIsLoading(false);
        return;
      }

      localStorage.setItem("sentinel_access_token", data.access_token);
      localStorage.setItem("sentinel_refresh_token", data.refresh_token);
      setUser(data.user);
      setIsAuthenticated(true);
      setIsSessionTimedOut(false);
      setIsLoading(false);
    } catch (err: any) {
      setIsLoading(false);
      throw err.response?.data?.detail || "Re-authentication failed";
    }
  };

  const loadDashboardData = async () => {
    if (!isAuthenticated) return;
    try {
      const [sessionsRes, devicesRes, logsRes] = await Promise.all([
        api.get("/api/sessions"),
        api.get("/api/trusted-devices"),
        api.get("/api/audit-logs"),
      ]);
      setActiveSessions(sessionsRes.data);
      setTrustedDevices(devicesRes.data);
      setAuditLogs(logsRes.data);
    } catch (err) {
      console.error("Failed to load dashboard data", err);
    }
  };

  const terminateSession = async (sessionId: number) => {
    try {
      await api.delete(`/api/sessions/${sessionId}`);
      setActiveSessions((prev) => prev.filter((s) => s.id !== sessionId));
      loadDashboardData();
    } catch (err: any) {
      throw err.response?.data?.detail || "Failed to terminate session";
    }
  };

  const revokeDevice = async (deviceId: number) => {
    try {
      await api.delete(`/api/trusted-devices/${deviceId}`);
      setTrustedDevices((prev) => prev.filter((d) => d.id !== deviceId));
      loadDashboardData();
    } catch (err: any) {
      throw err.response?.data?.detail || "Failed to revoke device";
    }
  };

  const forgotPassword = async (email: string) => {
    try {
      const res = await api.post("/api/auth/forgot-password", { email });
      setLastEmail(email);
      return res.data.message;
    } catch (err: any) {
      throw err.response?.data?.detail || "Password recovery request failed";
    }
  };

  const resetPassword = async (email: string, code: string, newPass: string) => {
    try {
      const res = await api.post("/api/auth/reset-password", {
        email,
        otp_code: code,
        new_password: newPass,
      });
      return res.data.message;
    } catch (err: any) {
      throw err.response?.data?.detail || "Failed to reset password";
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoading,
        isSessionTimedOut,
        otpRequired,
        otpEmail,
        activeSessions,
        trustedDevices,
        auditLogs,
        login,
        verifyOtp,
        logout,
        logoutEverywhere,
        terminateSession,
        revokeDevice,
        forgotPassword,
        resetPassword,
        loadDashboardData,
        reauthenticate,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
