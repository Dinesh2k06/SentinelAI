from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime

# Profile schemas
class EmployeeProfileBase(BaseModel):
    name: str
    department: str
    role: str
    employee_id: str
    avatar_url: Optional[str] = None

class EmployeeProfileResponse(EmployeeProfileBase):
    id: int
    user_id: int

    class Config:
        from_attributes = True

# User schemas
class UserBase(BaseModel):
    email: EmailStr

class UserResponse(UserBase):
    id: int
    is_active: bool
    is_locked: bool
    password_changed_at: datetime
    profile: Optional[EmployeeProfileResponse] = None

    class Config:
        from_attributes = True

# Login schemas
class LoginRequest(BaseModel):
    email: str  # Can be loose initially, we'll validate formatting
    password: str
    device_fingerprint: str
    device_name: str

class LoginResponse(BaseModel):
    requires_otp: bool
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_type: Optional[str] = None
    otp_session_id: Optional[str] = None  # Temp session identifier for OTP stage
    user: Optional[UserResponse] = None
    error_type: Optional[str] = None  # To flag specific validation error type if any

# OTP verify schema
class OTPVerifyRequest(BaseModel):
    email: EmailStr
    otp_code: str
    device_fingerprint: str
    device_name: str

class OTPVerifyResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str
    user: UserResponse

# Forgot password schemas
class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ForgotPasswordVerifyRequest(BaseModel):
    email: EmailStr
    otp_code: str
    new_password: str

# Audit logs schemas
class AuditLogResponse(BaseModel):
    id: int
    email: str
    event_type: str
    status: str
    details: Optional[str] = None
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Trusted Device schemas
class TrustedDeviceResponse(BaseModel):
    id: int
    device_fingerprint: str
    trusted_name: str
    trusted_at: datetime
    last_used_at: datetime

    class Config:
        from_attributes = True

# Session schemas
class SessionResponse(BaseModel):
    id: int
    created_at: datetime
    expires_at: datetime
    user_agent: Optional[str] = None
    ip_address: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True

# Password Reset confirmation response
class MessageResponse(BaseModel):
    status: str
    message: str

# =====================================================================
# SIMULATOR SCHEMAS (PHASE 2)
# =====================================================================

class BranchResponse(BaseModel):
    id: int
    name: str
    code: str
    location: str

    class Config:
        from_attributes = True

class EmployeeResponse(BaseModel):
    id: int
    employee_id: str
    name: str
    role: str
    department: str
    working_hours_start: str
    working_hours_end: str
    preferred_device: Optional[str]
    trusted_device: Optional[str]
    office_location: Optional[str]
    branch: BranchResponse
    user_id: Optional[int]

    class Config:
        from_attributes = True

class EventResponse(BaseModel):
    id: int
    timestamp: datetime
    employee_id: str
    role: str
    department: str
    device: str
    os: str
    browser: str
    location: str
    ip_address: str
    activity: str
    target_resource: str
    download_size: int
    upload_size: int
    session_id: str
    is_malicious: bool

    class Config:
        from_attributes = True

class SimulatorStatusResponse(BaseModel):
    is_running: bool
    speed_factor: float
    total_employees: int
    online_employees: int
    events_generated_count: int
    current_sim_time: str
    events_per_second: float

class SimulatorControlRequest(BaseModel):
    action: str  # 'start', 'pause', 'resume', 'stop', 'reset', 'inject_attack', 'generate_100', 'generate_1000'
    speed_factor: Optional[float] = None

class UserActionRequest(BaseModel):
    activity: str
    target_resource: str
    download_size: Optional[int] = 0
    upload_size: Optional[int] = 0


# =====================================================================
# BEHAVIOUR ANALYTICS SCHEMAS (PHASE 3)
# =====================================================================

class BehaviourProfileResponse(BaseModel):
    id: int
    employee_id: str
    role: str
    department: str
    learning_confidence: float
    stability: float
    baseline_established: bool
    last_updated: datetime
    profile_data: str  # JSON representation of extracted statistics

    class Config:
        from_attributes = True

class BehaviourFingerprintResponse(BaseModel):
    id: int
    employee_id: str
    behavior_vector: str  # JSON list of normalized floats
    stability: float
    drift: float
    last_updated: datetime

    class Config:
        from_attributes = True

class BehaviourFeatureResponse(BaseModel):
    id: int
    employee_id: str
    feature_name: str
    feature_value: float
    last_updated: datetime

    class Config:
        from_attributes = True

class BehaviourHistoryResponse(BaseModel):
    id: int
    employee_id: str
    date_logged: datetime
    activity_count: int
    avg_login_time_offset: float
    total_download_size: int
    total_upload_size: int

    class Config:
        from_attributes = True

class BehaviourDriftResponse(BaseModel):
    id: int
    employee_id: str
    timestamp: datetime
    drift_score: float
    details: Optional[str] = None

    class Config:
        from_attributes = True

class LearningMetricsResponse(BaseModel):
    id: int
    employee_id: str
    confidence: float
    data_points_count: int
    baseline_established: bool

    class Config:
        from_attributes = True

class ClusterNodeResponse(BaseModel):
    employee_id: str
    name: str
    role: str
    department: str
    x: float
    y: float
    cluster_id: int
    learning_confidence: float
    drift_score: float


# =====================================================================
# RISK INTELLIGENCE SCHEMAS (PHASE 4)
# =====================================================================

class RiskProfileResponse(BaseModel):
    id: int
    employee_id: str
    current_score: float
    trend: str
    last_calculated: datetime

    class Config:
        from_attributes = True

class RiskHistoryResponse(BaseModel):
    id: int
    employee_id: str
    timestamp: datetime
    score: float
    activity: str
    reasons: str  # JSON list of reason strings

    class Config:
        from_attributes = True

class RiskContributorResponse(BaseModel):
    id: int
    employee_id: str
    identity_risk: float
    behaviour_risk: float
    device_risk: float
    location_risk: float
    data_access_risk: float
    privilege_risk: float
    historical_risk: float
    last_updated: datetime

    class Config:
        from_attributes = True

class RiskRecommendationResponse(BaseModel):
    id: int
    employee_id: str
    recommendation: str
    severity: str
    created_at: datetime

    class Config:
        from_attributes = True

class RiskPredictionResponse(BaseModel):
    id: int
    employee_id: str
    current_score: float
    predicted_score: float
    minutes_until_threshold: int
    threshold_breached: bool
    last_updated: datetime

    class Config:
        from_attributes = True

# =====================================================================
# ADAPTIVE RESPONSE SCHEMAS (PHASE 5)
# =====================================================================

class ResponsePolicyCreate(BaseModel):
    name: str
    condition_ast: str  # JSON AST condition definition
    response_action: str

class ResponsePolicyResponse(BaseModel):
    id: int
    name: str
    condition_ast: str
    response_action: str
    is_active: bool

    class Config:
        from_attributes = True

class IncidentResponse(BaseModel):
    id: int
    incident_id: str
    employee_id: str
    severity: str
    evidence: str
    timeline: str  # JSON list of timeline steps
    recommendation: str
    status: str
    telemetry: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

class IncidentStatusUpdate(BaseModel):
    status: str  # "Open", "Investigating", "Resolved", "False Positive"

class ActionHistoryResponse(BaseModel):
    id: int
    employee_id: str
    action_taken: str
    reason: str
    confidence: float
    timestamp: datetime

    class Config:
        from_attributes = True

class NotificationResponse(BaseModel):
    id: int
    employee_id: str
    channel: str
    message: str
    sent_at: datetime
    delivered: bool

    class Config:
        from_attributes = True

class SimulationRequest(BaseModel):
    risk_score: float
    activity: str
    target_resource: str
    employee_id: str

class SessionControlRequest(BaseModel):
    employee_id: str
    action: str  # "logout", "pause", "resume", "restrict"


# =====================================================================
# AI SECURITY COPILOT SCHEMAS (PHASE 8)
# =====================================================================

class CopilotMessageResponse(BaseModel):
    id: int
    conversation_id: str
    role: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True

class CopilotConversationResponse(BaseModel):
    id: int
    conversation_id: str
    title: str
    created_at: datetime
    updated_at: datetime
    messages: List[CopilotMessageResponse] = []

    class Config:
        from_attributes = True

class CopilotChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None

class CopilotChatResponse(BaseModel):
    conversation_id: str
    message_id: str
    role: str
    content: str
    response_structured: Optional[dict] = None
    voice_summary: Optional[str] = None
    created_at: datetime

class CopilotReportCreate(BaseModel):
    title: str
    target_audience: str
    report_type: str
    summary: str
    content: str

class CopilotReportResponse(BaseModel):
    id: int
    report_id: str
    title: str
    target_audience: str
    report_type: str
    summary: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True

class CopilotSavedQueryCreate(BaseModel):
    query_text: str
    title: str

class CopilotSavedQueryResponse(BaseModel):
    id: int
    query_text: str
    sql_query: Optional[str] = None
    title: str
    created_at: datetime

    class Config:
        from_attributes = True

class CopilotPinnedInsightCreate(BaseModel):
    title: str
    insight_type: str
    content: str

class CopilotPinnedInsightResponse(BaseModel):
    id: int
    title: str
    insight_type: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True


# =====================================================================
# DIGITAL TWIN & ATTACK SIMULATION SCHEMAS (PHASE 10)
# =====================================================================

class AttackTemplateResponse(BaseModel):
    id: int
    name: str
    category: str
    severity: str
    description: Optional[str] = None
    steps: str
    estimated_duration_mins: int
    target_resource: Optional[str] = None

    class Config:
        from_attributes = True


class SimulationStartRequest(BaseModel):
    analyst_username: Optional[str] = "SOC Analyst"


class SimulationAttackRequest(BaseModel):
    employee_id: str
    template_name: str
    severity: str
    duration_mins: int
    target_resource: str


class SimulationStatusResponse(BaseModel):
    session_id: Optional[str] = None
    status: str
    started_at: Optional[datetime] = None
    events_generated_count: int
    eps: float
    active_attacks_count: int


class AttackHistoryResponse(BaseModel):
    id: int
    session_id: str
    employee_id: str
    employee_name: str
    attack_type: str
    target_resource: Optional[str] = None
    severity: str
    status: str
    started_at: datetime
    ended_at: Optional[datetime] = None
    detection_time_sec: Optional[int] = None
    response_time_sec: Optional[int] = None
    investigation_time_sec: Optional[int] = None
    data_loss_prevented_mb: Optional[int] = None
    business_impact: Optional[str] = None
    ai_confidence: Optional[int] = None

    class Config:
        from_attributes = True


class TrainingResultCreate(BaseModel):
    session_id: str
    analyst_username: str
    accuracy: int
    speed_sec: int
    correct_actions: int
    incorrect_actions: int
    score: int


class TrainingResultResponse(BaseModel):
    id: int
    session_id: str
    analyst_username: str
    accuracy: int
    speed_sec: int
    correct_actions: int
    incorrect_actions: int
    score: int
    completed_at: datetime

    class Config:
        from_attributes = True




