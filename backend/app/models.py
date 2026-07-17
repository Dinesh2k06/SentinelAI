from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text, Float
from sqlalchemy.types import TypeDecorator
from sqlalchemy.orm import relationship
from datetime import datetime
from app.timezone_helper import get_ist_time, IST
from app.database import Base

class AwareDateTime(TypeDecorator):
    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None:
            if value.tzinfo is not None:
                return value.astimezone(IST).replace(tzinfo=None)
        return value

    def process_result_value(self, value, dialect):
        if value is not None:
            if value.tzinfo is None:
                return value.replace(tzinfo=IST)
        return value

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    is_locked = Column(Boolean, default=False)
    failed_login_attempts = Column(Integer, default=0)
    password_changed_at = Column(AwareDateTime, default=get_ist_time)
    locked_until = Column(AwareDateTime, nullable=True)

    # Relationships
    profile = relationship("EmployeeProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    trusted_devices = relationship("TrustedDevice", back_populates="user", cascade="all, delete-orphan")
    sessions = relationship("Session", back_populates="user", cascade="all, delete-orphan")
    otps = relationship("OTPRecord", back_populates="user", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="user", cascade="all, delete-orphan")
    
    # Simulation employee association
    sim_employee = relationship("Employee", back_populates="user", uselist=False)

class EmployeeProfile(Base):
    __tablename__ = "employee_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    name = Column(String, nullable=False)
    department = Column(String, nullable=False)
    role = Column(String, nullable=False)
    employee_id = Column(String, unique=True, nullable=False)
    avatar_url = Column(String, nullable=True)

    # Relationships
    user = relationship("User", back_populates="profile")

class TrustedDevice(Base):
    __tablename__ = "trusted_devices"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    device_fingerprint = Column(String, index=True, nullable=False)
    trusted_name = Column(String, nullable=False)
    trusted_at = Column(AwareDateTime, default=get_ist_time)
    last_used_at = Column(AwareDateTime, default=get_ist_time)

    # Relationships
    user = relationship("User", back_populates="trusted_devices")

class Session(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    token = Column(String, unique=True, index=True, nullable=False)
    is_active = Column(Boolean, default=True)
    expires_at = Column(AwareDateTime, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)
    user_agent = Column(String, nullable=True)
    ip_address = Column(String, nullable=True)

    # Relationships
    user = relationship("User", back_populates="sessions")

class OTPRecord(Base):
    __tablename__ = "otp_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    code = Column(String, nullable=False)
    is_used = Column(Boolean, default=False)
    expires_at = Column(AwareDateTime, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)
    attempts = Column(Integer, default=0)

    # Relationships
    user = relationship("User", back_populates="otps")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    email = Column(String, nullable=False)
    event_type = Column(String, nullable=False)
    status = Column(String, nullable=False)
    details = Column(Text, nullable=True)
    ip_address = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    created_at = Column(AwareDateTime, default=get_ist_time)

    # Relationships
    user = relationship("User", back_populates="audit_logs")


# =====================================================================
# SIMULATOR TABLES (PHASE 2)
# =====================================================================

class Branch(Base):
    __tablename__ = "branches"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    code = Column(String, unique=True, nullable=False)
    location = Column(String, nullable=False)
    timezone_offset = Column(Integer, default=0, nullable=False)  # Hours offset from UTC (EST=-5, GMT=0, JST=+9)

    # Relationships
    employees = relationship("Employee", back_populates="branch")

class Employee(Base):
    __tablename__ = "employees"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    role = Column(String, nullable=False)  # DBA, Security Analyst, loan officer, etc.
    department = Column(String, nullable=False)
    working_hours_start = Column(String, default="09:00")  # HH:MM
    working_hours_end = Column(String, default="18:00")    # HH:MM
    preferred_device = Column(String, nullable=True)
    trusted_device = Column(String, nullable=True)
    office_location = Column(String, nullable=True)
    behavior_profile = Column(Text, nullable=True)  # JSON-encoded weights/patterns
    
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, unique=True)  # Associated human user

    # Relationships
    branch = relationship("Branch", back_populates="employees")
    user = relationship("User", back_populates="sim_employee")
    devices = relationship("Device", back_populates="employee", cascade="all, delete-orphan")

class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id"), nullable=False)
    device_fingerprint = Column(String, unique=True, index=True, nullable=False)
    device_name = Column(String, nullable=False)
    os = Column(String, nullable=False)
    browser = Column(String, nullable=False)
    ip_address = Column(String, nullable=False)
    is_trusted = Column(Boolean, default=True)

    # Relationships
    employee = relationship("Employee", back_populates="devices")

class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(AwareDateTime, default=get_ist_time, nullable=False, index=True)
    employee_id = Column(String, index=True, nullable=False)
    role = Column(String, nullable=False)
    department = Column(String, nullable=False)
    device = Column(String, nullable=False)
    os = Column(String, nullable=False)
    browser = Column(String, nullable=False)
    location = Column(String, nullable=False)
    ip_address = Column(String, nullable=False)
    activity = Column(String, nullable=False)  # 'Login', 'Open Database', 'Download Report', etc.
    target_resource = Column(String, nullable=False)
    download_size = Column(Integer, default=0)  # in bytes
    upload_size = Column(Integer, default=0)    # in bytes
    session_id = Column(String, nullable=False)
    is_malicious = Column(Boolean, default=False, index=True)

class BehaviourProfile(Base):
    __tablename__ = "behaviour_profiles"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    role = Column(String, nullable=False)
    department = Column(String, nullable=False)
    learning_confidence = Column(Float, default=0.0)
    stability = Column(Float, default=0.0)
    baseline_established = Column(Boolean, default=False)
    last_updated = Column(AwareDateTime, default=get_ist_time)
    profile_data = Column(String, nullable=False)  # JSON-encoded statistics

class BehaviourFingerprint(Base):
    __tablename__ = "behaviour_fingerprints"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    behavior_vector = Column(String, nullable=False)  # JSON list of normalized floats
    stability = Column(Float, default=0.0)
    drift = Column(Float, default=0.0)
    last_updated = Column(AwareDateTime, default=get_ist_time)

class BehaviourFeature(Base):
    __tablename__ = "behaviour_features"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    feature_name = Column(String, nullable=False)
    feature_value = Column(Float, nullable=False)
    last_updated = Column(AwareDateTime, default=get_ist_time)

class BehaviourHistory(Base):
    __tablename__ = "behaviour_history"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    date_logged = Column(AwareDateTime, default=get_ist_time)
    activity_count = Column(Integer, default=0)
    avg_login_time_offset = Column(Float, default=0.0)
    total_download_size = Column(Integer, default=0)
    total_upload_size = Column(Integer, default=0)

class BehaviourDrift(Base):
    __tablename__ = "behaviour_drifts"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    timestamp = Column(AwareDateTime, default=get_ist_time)
    drift_score = Column(Float, nullable=False)
    details = Column(String, nullable=True)

class LearningMetric(Base):
    __tablename__ = "learning_metrics"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    confidence = Column(Float, default=0.0)
    data_points_count = Column(Integer, default=0)
    baseline_established = Column(Boolean, default=False)

class RiskProfile(Base):
    __tablename__ = "risk_profiles"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    current_score = Column(Float, default=0.0)
    trend = Column(String, default="Stable")  # "Increasing", "Decreasing", "Stable"
    last_calculated = Column(AwareDateTime, default=get_ist_time)

class RiskHistory(Base):
    __tablename__ = "risk_history"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    timestamp = Column(AwareDateTime, default=get_ist_time, index=True)
    score = Column(Float, default=0.0)
    activity = Column(String, nullable=False)
    reasons = Column(String, nullable=False)  # JSON-encoded array of reason strings

class RiskContributor(Base):
    __tablename__ = "risk_contributors"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    identity_risk = Column(Float, default=0.0)
    behaviour_risk = Column(Float, default=0.0)
    device_risk = Column(Float, default=0.0)
    location_risk = Column(Float, default=0.0)
    data_access_risk = Column(Float, default=0.0)
    privilege_risk = Column(Float, default=0.0)
    historical_risk = Column(Float, default=0.0)
    last_updated = Column(AwareDateTime, default=get_ist_time)

class RiskRecommendation(Base):
    __tablename__ = "risk_recommendations"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    recommendation = Column(String, nullable=False)
    severity = Column(String, default="Low")  # "Low", "Medium", "High", "Critical"
    created_at = Column(AwareDateTime, default=get_ist_time)

class RiskPrediction(Base):
    __tablename__ = "risk_predictions"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False, unique=True)
    current_score = Column(Float, default=0.0)
    predicted_score = Column(Float, default=0.0)
    minutes_until_threshold = Column(Integer, default=0)
    threshold_breached = Column(Boolean, default=False)
    last_updated = Column(AwareDateTime, default=get_ist_time)

class ResponsePolicy(Base):
    __tablename__ = "response_policies"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    condition_ast = Column(String, nullable=False)  # JSON-encoded logic AST definition
    response_action = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)

class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(String, unique=True, index=True, nullable=False)
    employee_id = Column(String, index=True, nullable=False)
    severity = Column(String, nullable=False)  # "Low", "Medium", "High", "Critical"
    evidence = Column(String, nullable=False)
    timeline = Column(String, nullable=False)  # JSON-encoded array of timeline steps
    recommendation = Column(String, nullable=False)
    status = Column(String, default="Open")  # "Open", "Investigating", "Resolved", "False Positive"
    telemetry = Column(String, nullable=True)  # JSON-encoded evidence telemetry block
    created_at = Column(AwareDateTime, default=get_ist_time)

class ActionHistory(Base):
    __tablename__ = "action_history"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    action_taken = Column(String, nullable=False)
    reason = Column(String, nullable=False)
    confidence = Column(Float, default=1.0)
    timestamp = Column(AwareDateTime, default=get_ist_time)

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(String, index=True, nullable=False)
    channel = Column(String, nullable=False)  # "Email", "SMS", "Push", "Slack", "Teams", "SOC"
    message = Column(String, nullable=False)
    sent_at = Column(AwareDateTime, default=get_ist_time)
    delivered = Column(Boolean, default=True)


# =====================================================================
# INVESTIGATION CENTER TABLES (PHASE 7)
# =====================================================================

class InvestigationCase(Base):
    __tablename__ = "investigation_cases"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String, unique=True, index=True, nullable=False)  # e.g. "CASE-2026-001"
    employee_id = Column(String, index=True, nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    analyst = Column(String, nullable=False, default="SOC Analyst")
    priority = Column(String, nullable=False, default="Medium")  # "Low", "Medium", "High", "Critical"
    status = Column(String, nullable=False, default="Open")      # "Open", "Investigating", "Resolved", "Closed"
    tags = Column(String, nullable=True)                          # comma-separated tags
    created_at = Column(AwareDateTime, default=get_ist_time)
    updated_at = Column(AwareDateTime, default=get_ist_time, onupdate=get_ist_time)

    # Relationships
    comments = relationship("CaseComment", back_populates="case", cascade="all, delete-orphan")
    evidence = relationship("CaseEvidence", back_populates="case", cascade="all, delete-orphan")


class CaseComment(Base):
    __tablename__ = "case_comments"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("investigation_cases.id"), nullable=False)
    analyst_name = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)

    # Relationships
    case = relationship("InvestigationCase", back_populates="comments")


class CaseEvidence(Base):
    __tablename__ = "case_evidence"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("investigation_cases.id"), nullable=False)
    employee_id = Column(String, index=True, nullable=False)
    evidence_type = Column(String, nullable=False)   # "File Download", "DB Access", "USB", "Login", "Network"
    description = Column(Text, nullable=False)
    severity = Column(String, default="Medium")       # "Low", "Medium", "High", "Critical"
    source_event_id = Column(Integer, nullable=True)  # FK to events.id if applicable
    timestamp = Column(AwareDateTime, default=get_ist_time)

    # Relationships
    case = relationship("InvestigationCase", back_populates="evidence")


# =====================================================================
# AI SECURITY COPILOT TABLES (PHASE 8)
# =====================================================================

class CopilotConversation(Base):
    __tablename__ = "copilot_conversations"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(String, unique=True, index=True, nullable=False) # e.g. "CONV-12345"
    title = Column(String, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)
    updated_at = Column(AwareDateTime, default=get_ist_time, onupdate=get_ist_time)

    # Relationships
    messages = relationship("CopilotMessage", back_populates="conversation", cascade="all, delete-orphan")


class CopilotMessage(Base):
    __tablename__ = "copilot_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(String, ForeignKey("copilot_conversations.conversation_id"), nullable=False)
    role = Column(String, nullable=False) # "user" or "assistant"
    content = Column(Text, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)

    # Relationships
    conversation = relationship("CopilotConversation", back_populates="messages")


class CopilotReport(Base):
    __tablename__ = "copilot_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(String, unique=True, index=True, nullable=False) # e.g. "REP-12345"
    title = Column(String, nullable=False)
    target_audience = Column(String, nullable=False) # "SOC Analyst", "Manager", "CISO", "CEO", "Board Members"
    report_type = Column(String, nullable=False) # "Daily", "Weekly", "Incident", "Behaviour", "Risk", "Executive"
    summary = Column(Text, nullable=False)
    content = Column(Text, nullable=False) # markdown or JSON string of content
    created_at = Column(AwareDateTime, default=get_ist_time)


class CopilotSavedQuery(Base):
    __tablename__ = "copilot_saved_queries"

    id = Column(Integer, primary_key=True, index=True)
    query_text = Column(String, nullable=False)
    sql_query = Column(String, nullable=True)
    title = Column(String, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)


class CopilotPinnedInsight(Base):
    __tablename__ = "copilot_pinned_insights"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    insight_type = Column(String, nullable=False) # "Risk", "Behaviour", "Threat"
    content = Column(Text, nullable=False)
    created_at = Column(AwareDateTime, default=get_ist_time)


# =====================================================================
# DIGITAL TWIN & ATTACK SIMULATION TABLES (PHASE 10)
# =====================================================================

class AttackTemplate(Base):
    __tablename__ = "attack_templates"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False) # e.g. "Insider Data Theft"
    category = Column(String, nullable=False) # e.g. "Data Exfiltration"
    severity = Column(String, nullable=False) # "High", "Critical", etc.
    description = Column(Text, nullable=True)
    steps = Column(Text, nullable=False) # JSON list of steps
    estimated_duration_mins = Column(Integer, default=5)
    target_resource = Column(String, nullable=True)


class SimulationSession(Base):
    __tablename__ = "simulation_sessions"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, unique=True, index=True, nullable=False) # e.g. "SIM-12345"
    status = Column(String, nullable=False, default="Stopped") # "Running", "Paused", "Stopped"
    started_at = Column(AwareDateTime, default=get_ist_time)
    ended_at = Column(AwareDateTime, nullable=True)
    analyst_username = Column(String, nullable=True)


class AttackHistory(Base):
    __tablename__ = "attack_history"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, nullable=False)
    employee_id = Column(String, nullable=False)
    employee_name = Column(String, nullable=False)
    attack_type = Column(String, nullable=False) # template name
    target_resource = Column(String, nullable=True)
    severity = Column(String, nullable=False)
    status = Column(String, nullable=False, default="Active") # "Active", "Completed", "Stopped"
    started_at = Column(AwareDateTime, default=get_ist_time)
    ended_at = Column(AwareDateTime, nullable=True)
    
    # Simulation Scoring metrics
    detection_time_sec = Column(Integer, nullable=True)
    response_time_sec = Column(Integer, nullable=True)
    investigation_time_sec = Column(Integer, nullable=True)
    data_loss_prevented_mb = Column(Integer, nullable=True)
    business_impact = Column(String, nullable=True)
    ai_confidence = Column(Integer, nullable=True)


class SimulationReplayData(Base):
    __tablename__ = "simulation_replay_data"

    id = Column(Integer, primary_key=True, index=True)
    history_id = Column(Integer, ForeignKey("attack_history.id"), nullable=False)
    event_index = Column(Integer, nullable=False)
    timestamp = Column(AwareDateTime, default=get_ist_time)
    event_data = Column(Text, nullable=False) # JSON payload representing event


class TrainingResult(Base):
    __tablename__ = "training_results"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, nullable=False)
    analyst_username = Column(String, nullable=False)
    accuracy = Column(Integer, nullable=False) # e.g. 0-100%
    speed_sec = Column(Integer, nullable=False) # response time
    correct_actions = Column(Integer, nullable=False)
    incorrect_actions = Column(Integer, nullable=False)
    score = Column(Integer, nullable=False) # computed overall score
    completed_at = Column(AwareDateTime, default=get_ist_time)



