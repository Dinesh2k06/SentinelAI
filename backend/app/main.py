import os
import json
import random
import asyncio
from datetime import datetime, timedelta
from typing import List, Optional
from fastapi import FastAPI, Depends, HTTPException, status, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
import jwt
from dotenv import load_dotenv

from app import models, schemas, auth, crud, simulator, ai_engine, risk_engine, response_engine, timezone_helper
from app.seed import ensure_admin
from app.timezone_helper import get_ist_time
from app.database import Base, engine, get_db
from app.simulation_lab import seed_simulation_templates

# Load environment configuration
env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
load_dotenv(dotenv_path=env_path)

# Initialize database tables on startup
Base.metadata.create_all(bind=engine)

app = FastAPI(title="SentinelAI Banking Cybersecurity API", version="1.5.0")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Specify exact domain in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer()

# Startup event handler to auto-initialize simulator background runner
@app.on_event("startup")
def startup_event():
    simulator.start_simulator()
    ensure_admin()  # Guarantee admin@sentinelai.com exists on every boot
    
    # Pre-seed simulation templates
    db = next(get_db())
    try:
        seed_simulation_templates(db)
    finally:
        db.close()

# Auth dependencies
def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)) -> models.User:
    token = credentials.credentials
    try:
        payload = auth.decode_token(token, is_refresh=False)
        email = payload.get("sub")
        if not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token credentials",
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = crud.get_user_by_email(db, email)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )

    # Verify session is still active
    db_session = crud.get_active_session(db, token)
    if not db_session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been terminated",
        )
        
    return user

def get_token_str(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    return credentials.credentials


# =====================================================================
# PHASE 1 AUTHENTICATION ENDPOINTS
# =====================================================================

@app.post("/api/auth/login", response_model=schemas.LoginResponse)
def login(req: schemas.LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")
    email = req.email.strip().lower()

    user = crud.get_user_by_email(db, email)
    
    if not user:
        crud.create_audit_log(
            db, None, email, "Login Failed", "Failed", 
            details=f"Login attempt with non-existent email from {req.device_name}", 
            ip_address=ip, user_agent=ua
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.is_locked:
        if user.locked_until and user.locked_until > get_ist_time():
            crud.create_audit_log(
                db, user.id, email, "Login Failed", "Failed",
                details=f"Attempted login on locked account from {req.device_name}. Lock expires at {user.locked_until}",
                ip_address=ip, user_agent=ua
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is locked due to too many failed attempts. Try again later.",
            )
        else:
            crud.reset_failed_attempts(db, user)
            crud.create_audit_log(
                db, user.id, email, "Account Unlocked", "Success",
                details="Account automatically unlocked due to lockout time expiry",
                ip_address=ip, user_agent=ua
            )

    if not user.is_active:
        crud.create_audit_log(
            db, user.id, email, "Login Failed", "Failed",
            details="Attempted login on inactive account",
            ip_address=ip, user_agent=ua
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive. Contact administration.",
        )

    if not auth.verify_password(req.password, user.hashed_password):
        crud.increment_failed_attempts(db, user)
        attempts_left = max(0, 5 - user.failed_login_attempts)
        details = f"Incorrect password. Attempts left: {attempts_left}"
        
        if user.is_locked:
            details = "Incorrect password. Account is now locked."
            crud.create_audit_log(
                db, user.id, email, "Account Locked", "Failed",
                details="Account locked due to 5 failed attempts",
                ip_address=ip, user_agent=ua
            )
            
        crud.create_audit_log(
            db, user.id, email, "Login Failed", "Failed",
            details=details, ip_address=ip, user_agent=ua
        )
        
        err_msg = "Invalid email or password"
        if user.is_locked:
            err_msg = "Account locked due to too many failed attempts."
            
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=err_msg,
        )

    is_expired = False
    if user.password_changed_at:
        age = get_ist_time() - user.password_changed_at
        if age.days >= 90:
            is_expired = True

    if is_expired:
        crud.create_audit_log(
            db, user.id, email, "Login Failed", "Failed",
            details="Password expired. User must reset password.",
            ip_address=ip, user_agent=ua
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password has expired. Please reset your password.",
        )

    device_trusted = crud.is_device_trusted(db, user.id, req.device_fingerprint)

    # ── Zero Trust Policy: Super Admin accounts auto-trust any device ──────────
    # Super Admins are pre-authorized platform operators. OTP is skipped and the
    # device is registered on first use. All non-admin roles still require OTP.
    profile = db.query(models.EmployeeProfile).filter(models.EmployeeProfile.user_id == user.id).first()
    is_super_admin = profile and profile.role == "Super Admin"

    if device_trusted or is_super_admin:
        crud.reset_failed_attempts(db, user)
        
        access_token_expires = timedelta(minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15")))
        refresh_token_expires = timedelta(days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")))
        
        access_token = auth.create_access_token(data={"sub": user.email}, expires_delta=access_token_expires)
        refresh_token = auth.create_refresh_token(data={"sub": user.email}, expires_delta=refresh_token_expires)

        crud.create_session(
            db, user.id, token=access_token, 
            expires_in_days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")),
            user_agent=ua, ip_address=ip
        )

        login_detail = (
            f"Super Admin privileged access — device auto-trusted: {req.device_name}"
            if is_super_admin and not device_trusted
            else f"Direct login successful on trusted device: {req.device_name}"
        )
        crud.create_audit_log(
            db, user.id, email, "Login Success", "Success",
            details=login_detail,
            ip_address=ip, user_agent=ua
        )

        # Register/refresh the trusted device record
        crud.create_trusted_device(db, user.id, req.device_fingerprint, req.device_name)

        return schemas.LoginResponse(
            requires_otp=False,
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=schemas.UserResponse.model_validate(user)
        )
    else:
        otp_code = auth.generate_otp()
        crud.create_otp(db, user.id, otp_code, expires_in_seconds=int(os.getenv("OTP_EXPIRE_SECONDS", "300")))
        
        print(f"==================================================")
        print(f" SECURITY OTP FOR {user.email}: {otp_code}")
        print(f"==================================================")

        crud.create_audit_log(
            db, user.id, email, "OTP Generated", "Success",
            details=f"Device Untrusted ({req.device_name}). OTP generated and simulated sent to user.",
            ip_address=ip, user_agent=ua
        )

        return schemas.LoginResponse(
            requires_otp=True,
            otp_session_id=email
        )


@app.post("/api/auth/verify-otp", response_model=schemas.OTPVerifyResponse)
def verify_otp(req: schemas.OTPVerifyRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")
    email = req.email.strip().lower()

    user = crud.get_user_by_email(db, email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    otp_record = crud.get_active_otp(db, user.id)
    if not otp_record:
        crud.create_audit_log(
            db, user.id, email, "OTP Failed", "Failed",
            details="OTP expired, already used, or does not exist",
            ip_address=ip, user_agent=ua
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP code has expired or is invalid. Request a new one.",
        )

    if otp_record.code != req.otp_code.strip():
        crud.increment_otp_attempts(db, otp_record)
        crud.create_audit_log(
            db, user.id, email, "OTP Failed", "Failed",
            details=f"Incorrect OTP entered. Attempt {otp_record.attempts}/3",
            ip_address=ip, user_agent=ua
        )
        
        if otp_record.attempts >= 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Too many incorrect OTP attempts. This OTP has been invalidated.",
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Incorrect OTP code.",
            )

    crud.mark_otp_used(db, otp_record)
    crud.reset_failed_attempts(db, user)

    crud.create_trusted_device(db, user.id, req.device_fingerprint, req.device_name)

    access_token_expires = timedelta(minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15")))
    refresh_token_expires = timedelta(days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")))
    
    access_token = auth.create_access_token(data={"sub": user.email}, expires_delta=access_token_expires)
    refresh_token = auth.create_refresh_token(data={"sub": user.email}, expires_delta=refresh_token_expires)

    crud.create_session(
        db, user.id, token=access_token, 
        expires_in_days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")),
        user_agent=ua, ip_address=ip
    )

    crud.create_audit_log(
        db, user.id, email, "OTP Verified", "Success",
        details=f"OTP successfully verified. Registered device fingerprint: {req.device_name}",
        ip_address=ip, user_agent=ua
    )

    return schemas.OTPVerifyResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user=schemas.UserResponse.model_validate(user)
    )


@app.post("/api/auth/refresh", response_model=schemas.OTPVerifyResponse)
def refresh_session(payload: dict, request: Request, db: Session = Depends(get_db)):
    ref_token = payload.get("refresh_token")
    if not ref_token:
        raise HTTPException(status_code=400, detail="Refresh token required")

    try:
        decoded = auth.decode_token(ref_token, is_refresh=True)
        email = decoded.get("sub")
    except Exception:
        raise HTTPException(status_code=401, detail="Expired or invalid refresh token")

    user = crud.get_user_by_email(db, email)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User account is inactive or not found")

    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    access_token_expires = timedelta(minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15")))
    access_token = auth.create_access_token(data={"sub": user.email}, expires_delta=access_token_expires)

    crud.create_session(
        db, user.id, token=access_token, 
        expires_in_days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")),
        user_agent=ua, ip_address=ip
    )

    return schemas.OTPVerifyResponse(
        access_token=access_token,
        refresh_token=ref_token,
        token_type="bearer",
        user=schemas.UserResponse.model_validate(user)
    )


@app.post("/api/auth/forgot-password", response_model=schemas.MessageResponse)
def forgot_password(req: schemas.ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")
    email = req.email.strip().lower()

    user = crud.get_user_by_email(db, email)
    if user and user.is_active:
        otp_code = auth.generate_otp()
        crud.create_otp(db, user.id, otp_code, expires_in_seconds=int(os.getenv("OTP_EXPIRE_SECONDS", "300")))
        
        print(f"==================================================")
        print(f" PASSWORD RESET OTP FOR {user.email}: {otp_code}")
        print(f"==================================================")

        crud.create_audit_log(
            db, user.id, email, "Password Reset Request", "Success",
            details="Password reset requested. OTP generated.",
            ip_address=ip, user_agent=ua
        )
    else:
        crud.create_audit_log(
            db, None, email, "Password Reset Request", "Failed",
            details="Attempted password reset for non-existent/inactive user",
            ip_address=ip, user_agent=ua
        )

    return schemas.MessageResponse(
        status="success",
        message="If your account exists, a 6-digit OTP code has been generated. Please verify it to reset your password."
    )


@app.post("/api/auth/reset-password", response_model=schemas.MessageResponse)
def reset_password(req: schemas.ForgotPasswordVerifyRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")
    email = req.email.strip().lower()

    user = crud.get_user_by_email(db, email)
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="Invalid user or account inactive")

    otp_record = crud.get_active_otp(db, user.id)
    if not otp_record:
        raise HTTPException(status_code=400, detail="OTP code has expired or is invalid. Request a new one.")

    if otp_record.code != req.otp_code.strip():
        crud.increment_otp_attempts(db, otp_record)
        crud.create_audit_log(
            db, user.id, email, "OTP Failed", "Failed",
            details=f"Incorrect OTP entered for password reset. Attempt {otp_record.attempts}/3",
            ip_address=ip, user_agent=ua
        )
        raise HTTPException(status_code=400, detail="Incorrect OTP code.")

    crud.mark_otp_used(db, otp_record)
    
    new_hashed_pwd = auth.get_password_hash(req.new_password)
    crud.update_user_password(db, user, new_hashed_pwd)

    crud.create_audit_log(
        db, user.id, email, "Password Reset Success", "Success",
        details="Password changed successfully via OTP validation. Locked status reset.",
        ip_address=ip, user_agent=ua
    )

    return schemas.MessageResponse(
        status="success",
        message="Password has been successfully updated. You may now log in."
    )


@app.post("/api/auth/logout", response_model=schemas.MessageResponse)
def logout(request: Request, token: str = Depends(get_token_str), user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    crud.invalidate_session(db, token)
    crud.create_audit_log(
        db, user.id, user.email, "Logout", "Success",
        details="User logged out of current session",
        ip_address=ip, user_agent=ua
    )
    return schemas.MessageResponse(status="success", message="Logged out successfully")


@app.post("/api/auth/logout-everywhere", response_model=schemas.MessageResponse)
def logout_everywhere(request: Request, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    crud.invalidate_all_sessions(db, user.id)
    crud.create_audit_log(
        db, user.id, user.email, "Logout Everywhere", "Success",
        details="All active sessions revoked for this user",
        ip_address=ip, user_agent=ua
    )
    return schemas.MessageResponse(status="success", message="Logged out of all sessions successfully")


@app.get("/api/auth/me", response_model=schemas.UserResponse)
def get_me(user: models.User = Depends(get_current_user)):
    return user


@app.get("/api/audit-logs", response_model=List[schemas.AuditLogResponse])
def get_my_audit_logs(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return crud.get_audit_logs_for_user(db, user.email)


@app.get("/api/sessions", response_model=List[schemas.SessionResponse])
def get_my_sessions(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return crud.get_sessions_for_user(db, user.id)


@app.delete("/api/sessions/{session_id}", response_model=schemas.MessageResponse)
def terminate_session_id(session_id: int, request: Request, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    session = db.query(models.Session).filter(models.Session.id == session_id, models.Session.user_id == user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session.is_active = False
    db.commit()

    crud.create_audit_log(
        db, user.id, user.email, "Session Revoked", "Success",
        details=f"Session (ID: {session_id}, Created: {session.created_at}) terminated remotely by user.",
        ip_address=ip, user_agent=ua
    )
    return schemas.MessageResponse(status="success", message="Session terminated successfully")


@app.get("/api/trusted-devices", response_model=List[schemas.TrustedDeviceResponse])
def get_my_trusted_devices(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return crud.get_trusted_devices_for_user(db, user.id)


@app.delete("/api/trusted-devices/{device_id}", response_model=schemas.MessageResponse)
def revoke_trusted_device_id(device_id: int, request: Request, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    device = db.query(models.TrustedDevice).filter(models.TrustedDevice.id == device_id, models.TrustedDevice.user_id == user.id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    
    db.delete(device)
    db.commit()

    crud.create_audit_log(
        db, user.id, user.email, "Device Revoked", "Success",
        details=f"Device fingerprint '{device.device_fingerprint}' revoked (Name: {device.trusted_name}).",
        ip_address=ip, user_agent=ua
    )
    return schemas.MessageResponse(status="success", message="Device trust revoked successfully")


# =====================================================================
# SIMULATOR CONTROLLER & STREAMING (PHASE 2)
# =====================================================================

@app.post("/api/simulator/control", response_model=schemas.SimulatorStatusResponse)
async def control_simulator(req: schemas.SimulatorControlRequest, db: Session = Depends(get_db)):
    action = req.action.lower()
    
    if req.speed_factor is not None:
        if req.speed_factor < 0.1 or req.speed_factor > 100.0:
            raise HTTPException(status_code=400, detail="Speed factor must be between 0.1 and 100")
        simulator.simulator_state.speed_factor = req.speed_factor

    if action == "start":
        simulator.start_simulator()
    elif action == "pause":
        simulator.pause_simulator()
    elif action == "resume":
        simulator.resume_simulator()
    elif action == "stop":
        simulator.stop_simulator()
    elif action == "reset":
        simulator.stop_simulator()
        # Truncate Event table
        db.query(models.Event).delete()
        db.commit()
        simulator.simulator_state.events_generated_count = 0
    elif action == "inject_attack":
        await simulator.inject_attack_manually(db)
    elif action == "inject_insider":
        await simulator.inject_attack_manually(db, attack_type="Midnight Login")
    elif action == "inject_usb":
        await simulator.inject_attack_manually(db, attack_type="USB Data Copy")
    elif action == "inject_payroll":
        await simulator.inject_attack_manually(db, attack_type="Access Payroll")
    elif action == "generate_100":
        asyncio.create_task(simulator.generate_n_events_fast(db, 100))
    elif action == "generate_1000":
        asyncio.create_task(simulator.generate_n_events_fast(db, 1000))
    else:
        raise HTTPException(status_code=400, detail="Invalid simulator control instruction")

    return get_sim_status(db)


def get_sim_status(db: Session) -> schemas.SimulatorStatusResponse:
    # 1. Total employees count
    tot = db.query(models.Employee).count()
    
    # 2. Estimate online count
    # Loop seeded objects and check if current UTC time matches shifts
    all_emps = db.query(models.Employee).all()
    online = 0
    for emp in all_emps:
        if simulator.is_within_working_hours(emp):
            online += 1
            
    # Fallback to display online
    if online == 0 and tot > 0:
        online = int(tot * 0.4) # default 40% active

    # Calculate actual dynamic events per second
    events_per_sec = simulator.simulator_state.get_eps()

    return schemas.SimulatorStatusResponse(
        is_running=simulator.simulator_state.is_running,
        speed_factor=simulator.simulator_state.speed_factor,
        total_employees=tot,
        online_employees=online,
        events_generated_count=simulator.simulator_state.events_generated_count,
        current_sim_time=get_ist_time().isoformat(),
        events_per_second=events_per_sec
    )


@app.get("/api/simulator/status", response_model=schemas.SimulatorStatusResponse)
def get_simulator_status(db: Session = Depends(get_db)):
    return get_sim_status(db)


@app.get("/api/live-events")
async def stream_live_events():
    async def sse_generator():
        # Get individual listener queue
        queue = simulator.simulator_state.register_listener()
        try:
            # Yield handshake ping
            yield f"data: {json.dumps({'type': 'ping', 'message': 'SentinelAI Streaming connection live'})}\n\n"
            
            while True:
                # Wait for simulator thread to push events into queue
                event_item = await queue.get()
                yield f"data: {json.dumps(event_item)}\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            # Clean up
            simulator.simulator_state.unregister_listener(queue)

    return StreamingResponse(sse_generator(), media_type="text/event-stream")


@app.post("/api/events/user-action", response_model=schemas.MessageResponse)
async def log_user_click_action(req: schemas.UserActionRequest, request: Request, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    ip = request.client.host
    ua = request.headers.get("user-agent", "Unknown")

    # Map user to simulation employee via unique relation
    emp = db.query(models.Employee).filter(models.Employee.user_id == user.id).first()
    
    if not emp:
        # Fallback profile details if user seed profile is missing
        # Create a transient display name
        name = user.profile.name if user.profile else "Operator User"
        role = user.profile.role if user.profile else "Super Admin"
        dept = user.profile.department if user.profile else "Security"
        emp_id = user.profile.employee_id if user.profile else "EMP-REAL"
    else:
        name = emp.name
        role = emp.role
        dept = emp.department
        emp_id = emp.employee_id

    # Zero Trust Session Active Interception Check
    if response_engine.get_employee_restriction_status(emp_id) == "Locked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"ZERO TRUST ACTIVE INTERCEPTION: Transaction blocked. Employee credential node {emp_id} is statefully locked."
        )

    # Parse system details
    os_name = "Windows OS"
    browser_name = "Chrome"
    if "Firefox" in ua:
        browser_name = "Firefox"
    elif "Safari" in ua and "Chrome" not in ua:
        browser_name = "Safari"
    if "Mac" in ua:
        os_name = "macOS"
    elif "Linux" in ua:
        os_name = "Linux OS"

    # Create simulation Event
    session_id = "sess_user_" + "".join(random.choice("0123456789abcdef") for _ in range(8))
    event = models.Event(
        timestamp=get_ist_time(),
        employee_id=emp_id,
        role=role,
        department=dept,
        device=f"Operator Terminal ({browser_name})",
        os=os_name,
        browser=browser_name,
        location="HQ Command Center",
        ip_address=ip,
        activity=req.activity,
        target_resource=req.target_resource,
        download_size=req.download_size,
        upload_size=req.upload_size,
        session_id=session_id,
        is_malicious=False
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    try:
        await asyncio.to_thread(ai_engine.process_event, db, event)
        await asyncio.to_thread(risk_engine.evaluate_risk, db, event)
        
        # Pull latest dynamic risk score and trigger Zero Trust Adaptive Response
        risk_profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == event.employee_id).first()
        risk_score = risk_profile.current_score if risk_profile else 10.0
        await asyncio.to_thread(response_engine.evaluate_and_respond, db, event.employee_id, risk_score, event)
    except Exception as ai_err:
        print(f"AI Behavior baseline modeling pipeline exception: {ai_err}")

    # Broadcast to listeners
    payload = {
        "id": event.id,
        "timestamp": event.timestamp.isoformat(),
        "employee_id": event.employee_id,
        "name": name,
        "role": event.role,
        "department": event.department,
        "device": event.device,
        "os": event.os,
        "browser": event.browser,
        "location": event.location,
        "ip_address": event.ip_address,
        "activity": event.activity,
        "target_resource": event.target_resource,
        "download_size": event.download_size,
        "upload_size": event.upload_size,
        "session_id": event.session_id,
        "is_malicious": event.is_malicious
    }
    await simulator.simulator_state.broadcast(payload)

    # Also log to main security ledger (AuditLog)
    crud.create_audit_log(
        db,
        user_id=user.id,
        email=user.email,
        event_type="Operator Click Triggered",
        status="Success",
        details=f"User action: '{req.activity}' on '{req.target_resource}' logged as simulation event.",
        ip_address=ip,
        user_agent=ua
    )

    return schemas.MessageResponse(status="success", message="User action recorded in the simulation network")


@app.get("/api/employees", response_model=List[schemas.EmployeeResponse])
def list_employees(db: Session = Depends(get_db)):
    return db.query(models.Employee).all()


@app.get("/api/history", response_model=List[schemas.EventResponse])
def get_event_history(db: Session = Depends(get_db)):
    # Return last 100 events
    return db.query(models.Event).order_by(models.Event.timestamp.desc()).limit(150).all()


# =====================================================================
# AI BEHAVIOUR INTELLIGENCE ENDPOINTS (PHASE 3)
# =====================================================================

@app.get("/api/behaviour/profiles", response_model=List[schemas.BehaviourProfileResponse])
def list_behaviour_profiles(db: Session = Depends(get_db)):
    return db.query(models.BehaviourProfile).all()

@app.get("/api/behaviour/profile/{employee_id}")
def get_employee_behaviour_profile(employee_id: str, db: Session = Depends(get_db)):
    profile = db.query(models.BehaviourProfile).filter(models.BehaviourProfile.employee_id == employee_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Behaviour profile not found")
        
    timeline = db.query(models.BehaviourHistory).filter(models.BehaviourHistory.employee_id == employee_id).order_by(models.BehaviourHistory.date_logged.asc()).all()
    drifts = db.query(models.BehaviourDrift).filter(models.BehaviourDrift.employee_id == employee_id).order_by(models.BehaviourDrift.timestamp.desc()).all()
    sessions = db.query(models.Event).filter(models.Event.employee_id == employee_id).order_by(models.Event.timestamp.desc()).limit(15).all()

    return {
        "profile": {
            "id": profile.id,
            "employee_id": profile.employee_id,
            "role": profile.role,
            "department": profile.department,
            "learning_confidence": profile.learning_confidence,
            "stability": profile.stability,
            "baseline_established": profile.baseline_established,
            "last_updated": profile.last_updated.isoformat(),
            "profile_data": profile.profile_data
        },
        "timeline": [
            {
                "date": t.date_logged.strftime("%Y-%m-%d"),
                "activity_count": t.activity_count,
                "avg_login_time_offset": t.avg_login_time_offset,
                "total_download_size": t.total_download_size,
                "total_upload_size": t.total_upload_size
            } for t in timeline
        ],
        "drifts": [
            {
                "timestamp": d.timestamp.isoformat(),
                "drift_score": d.drift_score,
                "details": d.details
            } for d in drifts
        ],
        "sessions": [
            {
                "id": s.id,
                "timestamp": s.timestamp.isoformat(),
                "activity": s.activity,
                "target_resource": s.target_resource,
                "download_size": s.download_size,
                "upload_size": s.upload_size,
                "is_malicious": s.is_malicious,
                "location": s.location,
                "ip_address": s.ip_address,
                "device": s.device
            } for s in sessions
        ]
    }

@app.get("/api/behaviour/learning")
def get_learning_status(db: Session = Depends(get_db)):
    profiles = db.query(models.BehaviourProfile).all()
    total = len(profiles)
    
    learned = sum(1 for p in profiles if p.baseline_established)
    learning = total - learned
    
    avg_confidence = 0.0
    if total > 0:
        avg_confidence = sum(p.learning_confidence for p in profiles) / total

    fingerprints = db.query(models.BehaviourFingerprint).all()
    high_drift_count = sum(1 for f in fingerprints if f.drift > 0.40)

    return {
        "total_profiles": total,
        "employees_learned": learned,
        "employees_learning": learning,
        "average_confidence": avg_confidence,
        "high_drift_count": high_drift_count,
        "learning_progress": (learned / total) if total > 0 else 0.0
    }

@app.get("/api/behaviour/fingerprints", response_model=List[schemas.BehaviourFingerprintResponse])
def get_fingerprints(db: Session = Depends(get_db)):
    return db.query(models.BehaviourFingerprint).all()

@app.get("/api/behaviour/drift", response_model=List[schemas.BehaviourDriftResponse])
def get_behaviour_drift_logs(db: Session = Depends(get_db)):
    return db.query(models.BehaviourDrift).order_by(models.BehaviourDrift.timestamp.desc()).limit(100).all()

@app.get("/api/behaviour/clusters", response_model=List[schemas.ClusterNodeResponse])
def get_behaviour_clusters(db: Session = Depends(get_db)):
    return ai_engine.cluster_employees_behaviour(db)


# =====================================================================
# AI RISK INTELLIGENCE ENDPOINTS (PHASE 4)
# =====================================================================

@app.get("/api/risk/profiles", response_model=List[schemas.RiskProfileResponse])
def get_risk_profiles(db: Session = Depends(get_db)):
    return db.query(models.RiskProfile).all()

@app.get("/api/risk/profile/{employee_id}")
def get_employee_risk_profile(employee_id: str, db: Session = Depends(get_db)):
    profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == employee_id).first()
    if not profile:
        profile = models.RiskProfile(
            employee_id=employee_id,
            current_score=10.0,
            trend="Stable",
            last_calculated=get_ist_time()
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)

    contrib = db.query(models.RiskContributor).filter(models.RiskContributor.employee_id == employee_id).first()
    if not contrib:
        contrib = models.RiskContributor(
            employee_id=employee_id,
            identity_risk=10.0,
            behaviour_risk=10.0,
            device_risk=10.0,
            location_risk=10.0,
            data_access_risk=10.0,
            privilege_risk=10.0,
            historical_risk=10.0
        )
        db.add(contrib)
        db.commit()
        db.refresh(contrib)

    prediction = db.query(models.RiskPrediction).filter(models.RiskPrediction.employee_id == employee_id).first()
    if not prediction:
        prediction = models.RiskPrediction(
            employee_id=employee_id,
            current_score=profile.current_score,
            predicted_score=profile.current_score,
            minutes_until_threshold=0,
            threshold_breached=False
        )
        db.add(prediction)
        db.commit()
        db.refresh(prediction)

    recs = db.query(models.RiskRecommendation).filter(models.RiskRecommendation.employee_id == employee_id).all()
    history = db.query(models.RiskHistory).filter(models.RiskHistory.employee_id == employee_id).order_by(models.RiskHistory.timestamp.desc()).limit(20).all()

    latest_reasons = []
    if history:
        try:
            latest_reasons = json.loads(history[0].reasons)
        except Exception:
            latest_reasons = []

    return {
        "profile": {
            "employee_id": profile.employee_id,
            "current_score": profile.current_score,
            "trend": profile.trend,
            "last_calculated": profile.last_calculated.isoformat()
        },
        "contributors": {
            "identity_risk": contrib.identity_risk,
            "behaviour_risk": contrib.behaviour_risk,
            "device_risk": contrib.device_risk,
            "location_risk": contrib.location_risk,
            "data_access_risk": contrib.data_access_risk,
            "privilege_risk": contrib.privilege_risk,
            "historical_risk": contrib.historical_risk
        },
        "prediction": {
            "current_score": prediction.current_score,
            "predicted_score": prediction.predicted_score,
            "minutes_until_threshold": prediction.minutes_until_threshold,
            "threshold_breached": prediction.threshold_breached
        },
        "reasons": latest_reasons,
        "recommendations": [
            {
                "recommendation": r.recommendation,
                "severity": r.severity,
                "created_at": r.created_at.isoformat()
            } for r in recs
        ],
        "history": [
            {
                "timestamp": h.timestamp.isoformat(),
                "score": h.score,
                "activity": h.activity
            } for h in history
        ]
    }

@app.get("/api/risk/history", response_model=List[schemas.RiskHistoryResponse])
def get_global_risk_history(db: Session = Depends(get_db)):
    return db.query(models.RiskHistory).order_by(models.RiskHistory.timestamp.desc()).limit(100).all()

@app.get("/api/risk/breakdown")
def get_risk_breakdown(db: Session = Depends(get_db)):
    top_employees = db.query(models.RiskProfile).order_by(models.RiskProfile.current_score.desc()).limit(10).all()
    
    enriched_users = []
    for p in top_employees:
        emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
        enriched_users.append({
            "employee_id": p.employee_id,
            "name": emp.name if emp else "Operator",
            "role": emp.role if emp else "Unknown",
            "department": emp.department if emp else "Operations",
            "current_score": p.current_score,
            "trend": p.trend
        })

    profiles = db.query(models.RiskProfile).all()
    dept_scores = {}
    dept_counts = {}
    
    for p in profiles:
        emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
        dept = emp.department if emp else "Operations"
        
        dept_scores[dept] = dept_scores.get(dept, 0.0) + p.current_score
        dept_counts[dept] = dept_counts.get(dept, 0) + 1

    dept_averages = []
    for dept, total_score in dept_scores.items():
        count = dept_counts[dept]
        dept_averages.append({
            "department": dept,
            "average_score": total_score / count,
            "employee_count": count
        })
        
    dept_averages.sort(key=lambda x: x["average_score"], reverse=True)

    return {
        "top_high_risk_users": enriched_users,
        "department_averages": dept_averages,
        "critical_count": sum(1 for p in profiles if p.current_score >= 80.0),
        "high_count": sum(1 for p in profiles if 60.0 <= p.current_score < 80.0),
        "medium_count": sum(1 for p in profiles if 40.0 <= p.current_score < 60.0),
        "low_count": sum(1 for p in profiles if p.current_score < 40.0)
    }


# =====================================================================
# AI ADAPTIVE RESPONSE ENGINE ENDPOINTS (PHASE 5)
# =====================================================================

@app.get("/api/response/policies", response_model=List[schemas.ResponsePolicyResponse])
def get_response_policies(db: Session = Depends(get_db)):
    return db.query(models.ResponsePolicy).all()

@app.post("/api/response/policies", response_model=schemas.ResponsePolicyResponse)
def create_response_policy(policy: schemas.ResponsePolicyCreate, db: Session = Depends(get_db)):
    db_policy = models.ResponsePolicy(
        name=policy.name,
        condition_ast=policy.condition_ast,
        response_action=policy.response_action,
        is_active=True
    )
    db.add(db_policy)
    db.commit()
    db.refresh(db_policy)
    return db_policy

@app.delete("/api/response/policies/{policy_id}")
def delete_response_policy(policy_id: int, db: Session = Depends(get_db)):
    db.query(models.ResponsePolicy).filter(models.ResponsePolicy.id == policy_id).delete()
    db.commit()
    return {"message": f"Policy {policy_id} deleted successfully"}

@app.get("/api/response/incidents", response_model=List[schemas.IncidentResponse])
def get_incidents(db: Session = Depends(get_db)):
    return db.query(models.Incident).order_by(models.Incident.created_at.desc()).all()

@app.put("/api/response/incidents/{incident_id}")
def update_incident_status(incident_id: str, update_data: schemas.IncidentStatusUpdate, db: Session = Depends(get_db)):
    inc = db.query(models.Incident).filter(models.Incident.incident_id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    inc.status = update_data.status
    db.commit()
    return inc

@app.get("/api/response/history", response_model=List[schemas.ActionHistoryResponse])
def get_action_history(db: Session = Depends(get_db)):
    return db.query(models.ActionHistory).order_by(models.ActionHistory.timestamp.desc()).limit(100).all()

@app.get("/api/response/live-response")
def get_live_response_override_telemetry(db: Session = Depends(get_db)):
    # Gather blocked (Locked) and restricted users
    blocked = []
    restricted = []
    
    for emp_id, state in response_engine.active_restrictions.items():
        if state == "Locked":
            emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
            blocked.append({
                "employee_id": emp_id,
                "name": emp.name if emp else "Operator",
                "role": emp.role if emp else "Unknown",
                "department": emp.department if emp else "Unknown",
                "restricted_at": get_ist_time().isoformat()
            })
        elif state == "Restricted":
            emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
            restricted.append({
                "employee_id": emp_id,
                "name": emp.name if emp else "Operator",
                "role": emp.role if emp else "Unknown",
                "department": emp.department if emp else "Unknown",
                "restricted_at": get_ist_time().isoformat()
            })
            
    return {
        "blocked_users": blocked,
        "restricted_sessions": restricted
    }

@app.post("/api/response/simulate")
def simulate_policy_response(req: schemas.SimulationRequest, db: Session = Depends(get_db)):
    return response_engine.simulate_policy_triggers(
        db, req.risk_score, req.activity, req.target_resource, req.employee_id
    )

@app.post("/api/response/session-control")
def apply_session_manual_override(req: schemas.SessionControlRequest):
    # Map friendly controls: "logout" -> Locked, "pause" -> Paused, "resume" -> Standard, "restrict" -> Restricted
    state_map = {
        "logout": "Locked",
        "pause": "Paused",
        "resume": "Standard",
        "restrict": "Restricted"
    }
    
    target_state = state_map.get(req.action.lower(), "Standard")
    response_engine.update_employee_restriction_status(req.employee_id, target_state)
    
    return {
        "employee_id": req.employee_id,
        "action_executed": req.action,
        "new_override_state": target_state,
        "status": "Success"
    }


# =====================================================================
# PHASE 7: INVESTIGATION CENTER API ENDPOINTS
# =====================================================================

@app.get("/api/investigation/employees")
def get_investigation_employees(db: Session = Depends(get_db)):
    """
    Returns all employees enriched with risk score, incident count,
    online status, and restriction state for the Investigation employee list.
    """
    employees = db.query(models.Employee).all()
    result = []
    for emp in employees:
        risk = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == emp.employee_id).first()
        incident_count = db.query(models.Incident).filter(models.Incident.employee_id == emp.employee_id).count()
        malicious_events = db.query(models.Event).filter(
            models.Event.employee_id == emp.employee_id,
            models.Event.is_malicious == True
        ).count()
        restriction_status = response_engine.get_employee_restriction_status(emp.employee_id)
        
        result.append({
            "employee_id": emp.employee_id,
            "name": emp.name,
            "role": emp.role,
            "department": emp.department,
            "branch": emp.branch.location if emp.branch else "Unknown",
            "current_score": round(risk.current_score, 1) if risk else 0.0,
            "trend": risk.trend if risk else "Stable",
            "incident_count": incident_count,
            "malicious_event_count": malicious_events,
            "restriction_status": restriction_status,
            "preferred_device": emp.preferred_device or "Unknown",
            "office_location": emp.office_location or "Unknown",
        })
    
    result.sort(key=lambda x: x["current_score"], reverse=True)
    return result


@app.get("/api/investigation/employee/{employee_id}")
def get_employee_investigation_profile(employee_id: str, db: Session = Depends(get_db)):
    """
    Full investigation profile for a single employee including
    devices, risk contributors, behaviour fingerprint, and latest event.
    """
    emp = db.query(models.Employee).filter(models.Employee.employee_id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    risk = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == employee_id).first()
    contributors = db.query(models.RiskContributor).filter(models.RiskContributor.employee_id == employee_id).first()
    fingerprint = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.employee_id == employee_id).first()
    devices = db.query(models.Device).filter(models.Device.employee_id == emp.id).all()
    latest_event = db.query(models.Event).filter(
        models.Event.employee_id == employee_id
    ).order_by(models.Event.timestamp.desc()).first()
    incident_count = db.query(models.Incident).filter(models.Incident.employee_id == employee_id).count()
    restriction_status = response_engine.get_employee_restriction_status(employee_id)

    return {
        "employee_id": emp.employee_id,
        "name": emp.name,
        "role": emp.role,
        "department": emp.department,
        "branch": emp.branch.location if emp.branch else "Unknown",
        "branch_code": emp.branch.code if emp.branch else "N/A",
        "office_location": emp.office_location or "Unknown",
        "working_hours": f"{emp.working_hours_start} – {emp.working_hours_end}",
        "preferred_device": emp.preferred_device or "Unknown",
        "trusted_device": emp.trusted_device or "Unknown",
        "restriction_status": restriction_status,
        "incident_count": incident_count,
        "risk": {
            "current_score": round(risk.current_score, 1) if risk else 0.0,
            "trend": risk.trend if risk else "Stable",
            "last_calculated": risk.last_calculated.isoformat() if risk else None,
        },
        "contributors": {
            "identity": round(contributors.identity_risk, 1) if contributors else 0,
            "behaviour": round(contributors.behaviour_risk, 1) if contributors else 0,
            "device": round(contributors.device_risk, 1) if contributors else 0,
            "location": round(contributors.location_risk, 1) if contributors else 0,
            "data_access": round(contributors.data_access_risk, 1) if contributors else 0,
            "privilege": round(contributors.privilege_risk, 1) if contributors else 0,
            "historical": round(contributors.historical_risk, 1) if contributors else 0,
        } if contributors else {},
        "behaviour_fingerprint": {
            "stability": round(fingerprint.stability, 3) if fingerprint else 0,
            "drift": round(fingerprint.drift, 3) if fingerprint else 0,
            "last_updated": fingerprint.last_updated.isoformat() if fingerprint else None,
        } if fingerprint else {},
        "devices": [
            {
                "device_name": d.device_name,
                "os": d.os,
                "browser": d.browser,
                "ip_address": d.ip_address,
                "is_trusted": d.is_trusted,
                "fingerprint": d.device_fingerprint[:16] + "...",
            }
            for d in devices
        ],
        "latest_session": {
            "timestamp": latest_event.timestamp.isoformat() if latest_event else None,
            "activity": latest_event.activity if latest_event else None,
            "location": latest_event.location if latest_event else None,
            "ip_address": latest_event.ip_address if latest_event else None,
            "device": latest_event.device if latest_event else None,
            "session_id": latest_event.session_id if latest_event else None,
        } if latest_event else {},
    }


@app.get("/api/investigation/employee/{employee_id}/events")
def get_employee_events(employee_id: str, limit: int = 200, db: Session = Depends(get_db)):
    """Chronological event timeline for a specific employee."""
    events = db.query(models.Event).filter(
        models.Event.employee_id == employee_id
    ).order_by(models.Event.timestamp.desc()).limit(limit).all()

    return [
        {
            "id": e.id,
            "timestamp": e.timestamp.isoformat(),
            "activity": e.activity,
            "target_resource": e.target_resource,
            "device": e.device,
            "os": e.os,
            "browser": e.browser,
            "location": e.location,
            "ip_address": e.ip_address,
            "download_size": e.download_size,
            "upload_size": e.upload_size,
            "session_id": e.session_id,
            "is_malicious": e.is_malicious,
        }
        for e in events
    ]


@app.get("/api/investigation/employee/{employee_id}/risk-history")
def get_employee_risk_history(employee_id: str, limit: int = 100, db: Session = Depends(get_db)):
    """Risk score history for the interactive risk evolution chart."""
    history = db.query(models.RiskHistory).filter(
        models.RiskHistory.employee_id == employee_id
    ).order_by(models.RiskHistory.timestamp.asc()).limit(limit).all()

    return [
        {
            "timestamp": h.timestamp.isoformat(),
            "score": round(h.score, 1),
            "activity": h.activity,
            "reasons": h.reasons,
        }
        for h in history
    ]


@app.get("/api/investigation/employee/{employee_id}/location-history")
def get_employee_location_history(employee_id: str, db: Session = Depends(get_db)):
    """Unique locations and IPs seen for this employee."""
    events = db.query(
        models.Event.location,
        models.Event.ip_address,
        models.Event.timestamp
    ).filter(
        models.Event.employee_id == employee_id
    ).order_by(models.Event.timestamp.desc()).limit(500).all()

    seen = {}
    for e in events:
        key = f"{e.location}|{e.ip_address}"
        if key not in seen:
            seen[key] = {"location": e.location, "ip_address": e.ip_address, "last_seen": e.timestamp.isoformat(), "count": 0}
        seen[key]["count"] += 1

    return list(seen.values())


@app.get("/api/investigation/employee/{employee_id}/device-history")
def get_employee_device_history(employee_id: str, db: Session = Depends(get_db)):
    """All unique device+OS+browser combinations seen for this employee."""
    events = db.query(
        models.Event.device,
        models.Event.os,
        models.Event.browser,
        models.Event.ip_address,
        models.Event.timestamp
    ).filter(
        models.Event.employee_id == employee_id
    ).order_by(models.Event.timestamp.desc()).limit(500).all()

    seen = {}
    for e in events:
        key = f"{e.device}|{e.os}|{e.browser}"
        if key not in seen:
            seen[key] = {
                "device": e.device,
                "os": e.os,
                "browser": e.browser,
                "last_ip": e.ip_address,
                "last_seen": e.timestamp.isoformat(),
                "count": 0
            }
        seen[key]["count"] += 1

    # Also get registered devices
    emp = db.query(models.Employee).filter(models.Employee.employee_id == employee_id).first()
    registered = []
    if emp:
        registered = [{"device_name": d.device_name, "os": d.os, "browser": d.browser, "ip_address": d.ip_address, "is_trusted": d.is_trusted} for d in emp.devices]

    return {
        "observed_devices": list(seen.values()),
        "registered_devices": registered
    }


@app.post("/api/investigation/cases")
def create_investigation_case(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new investigation case for an employee."""
    import random as _random
    case_num = db.query(models.InvestigationCase).count() + 1
    case_id = f"CASE-{get_ist_time().year}-{case_num:04d}"

    analyst_name = user.profile.name if user.profile else user.email.split("@")[0]

    case = models.InvestigationCase(
        case_id=case_id,
        employee_id=payload.get("employee_id", ""),
        title=payload.get("title", f"Investigation: {payload.get('employee_id', '')}"),
        description=payload.get("description", ""),
        analyst=analyst_name,
        priority=payload.get("priority", "Medium"),
        status="Open",
        tags=payload.get("tags", ""),
    )
    db.add(case)
    db.commit()
    db.refresh(case)
    return {
        "case_id": case.case_id,
        "id": case.id,
        "title": case.title,
        "employee_id": case.employee_id,
        "analyst": case.analyst,
        "priority": case.priority,
        "status": case.status,
        "tags": case.tags,
        "created_at": case.created_at.isoformat(),
    }


@app.get("/api/investigation/cases")
def list_investigation_cases(employee_id: str = None, db: Session = Depends(get_db)):
    """List all investigation cases, optionally filtered by employee_id."""
    q = db.query(models.InvestigationCase)
    if employee_id:
        q = q.filter(models.InvestigationCase.employee_id == employee_id)
    cases = q.order_by(models.InvestigationCase.created_at.desc()).all()
    return [
        {
            "case_id": c.case_id,
            "id": c.id,
            "employee_id": c.employee_id,
            "title": c.title,
            "analyst": c.analyst,
            "priority": c.priority,
            "status": c.status,
            "tags": c.tags,
            "created_at": c.created_at.isoformat(),
            "comment_count": len(c.comments),
            "evidence_count": len(c.evidence),
        }
        for c in cases
    ]


@app.patch("/api/investigation/cases/{case_id}")
def update_investigation_case(
    case_id: str,
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update case status, priority, or description."""
    case = db.query(models.InvestigationCase).filter(models.InvestigationCase.case_id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    if "status" in payload:
        case.status = payload["status"]
    if "priority" in payload:
        case.priority = payload["priority"]
    if "description" in payload:
        case.description = payload["description"]
    if "tags" in payload:
        case.tags = payload["tags"]
    case.updated_at = get_ist_time()
    db.commit()
    db.refresh(case)
    return {"case_id": case.case_id, "status": case.status, "priority": case.priority}


@app.post("/api/investigation/cases/{case_id}/comments")
def add_case_comment(
    case_id: str,
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Add a comment to an investigation case."""
    case = db.query(models.InvestigationCase).filter(models.InvestigationCase.case_id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    analyst_name = user.profile.name if user.profile else user.email.split("@")[0]
    comment = models.CaseComment(
        case_id=case.id,
        analyst_name=analyst_name,
        message=payload.get("message", ""),
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return {
        "id": comment.id,
        "analyst_name": comment.analyst_name,
        "message": comment.message,
        "created_at": comment.created_at.isoformat()
    }


@app.get("/api/investigation/cases/{case_id}/comments")
def get_case_comments(case_id: str, db: Session = Depends(get_db)):
    """Retrieve all comments for a case."""
    case = db.query(models.InvestigationCase).filter(models.InvestigationCase.case_id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    return [
        {
            "id": c.id,
            "analyst_name": c.analyst_name,
            "message": c.message,
            "created_at": c.created_at.isoformat()
        }
        for c in sorted(case.comments, key=lambda x: x.created_at)
    ]


@app.post("/api/investigation/employee/{employee_id}/action")
def execute_investigation_action(
    employee_id: str,
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Execute a direct response action from the investigation workspace.
    Maps to response_engine restriction states.
    """
    action = payload.get("action", "")
    action_map = {
        "block": "Locked",
        "restrict_download": "Restricted",
        "read_only": "Restricted",
        "force_logout": "Locked",
        "resume": "Standard",
        "monitor": "Standard",
    }
    new_state = action_map.get(action.lower(), "Standard")
    response_engine.update_employee_restriction_status(employee_id, new_state)

    analyst_name = user.profile.name if user.profile else user.email.split("@")[0]
    action_record = models.ActionHistory(
        employee_id=employee_id,
        action_taken=f"[INVESTIGATION] {action.upper()} by {analyst_name}",
        reason=payload.get("reason", "Manual investigation action"),
        confidence=1.0,
        timestamp=get_ist_time()
    )
    db.add(action_record)
    db.commit()

    return {
        "employee_id": employee_id,
        "action": action,
        "new_state": new_state,
        "executed_by": analyst_name,
        "timestamp": get_ist_time().isoformat(),
        "status": "Success"
    }


# =====================================================================
# AI SECURITY COPILOT API ENDPOINTS (PHASE 8)
# =====================================================================

@app.post("/api/copilot/chat")
async def copilot_chat(
    req: schemas.CopilotChatRequest,
    stream: bool = False,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from app.copilot_engine import process_copilot_query
    
    # Resolve or create conversation
    conv_id = req.conversation_id
    if not conv_id:
        conv_num = db.query(models.CopilotConversation).count() + 1
        conv_id = f"CONV-{get_ist_time().strftime('%Y%m%d')}-{conv_num:04d}"
        conversation = models.CopilotConversation(
            conversation_id=conv_id,
            title=req.message[:50] if len(req.message) > 50 else req.message
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        
    # Write user message
    user_msg = models.CopilotMessage(
        conversation_id=conv_id,
        role="user",
        content=req.message,
        created_at=get_ist_time()
    )
    db.add(user_msg)
    db.commit()
    
    # Run the engine query
    result = process_copilot_query(db, req.message)
    
    # Write assistant message
    assistant_msg = models.CopilotMessage(
        conversation_id=conv_id,
        role="assistant",
        content=result["markdown_full"],
        created_at=get_ist_time()
    )
    db.add(assistant_msg)
    db.commit()
    
    # Return Streaming or JSON Response
    if stream:
        async def stream_generator():
            yield f"data: {json.dumps({'type': 'meta', 'conversation_id': conv_id})}\n\n"
            await asyncio.sleep(0.05)
            
            # Yield response chunk by chunk to simulate typing
            text = result["markdown_full"]
            chunk_size = 12
            for i in range(0, len(text), chunk_size):
                chunk = text[i:i+chunk_size]
                yield f"data: {json.dumps({'type': 'chunk', 'text': chunk})}\n\n"
                await asyncio.sleep(0.01)
                
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            
        return StreamingResponse(stream_generator(), media_type="text/event-stream")
        
    return schemas.CopilotChatResponse(
        conversation_id=conv_id,
        message_id=f"msg_{assistant_msg.id}",
        role="assistant",
        content=result["markdown_full"],
        response_structured=result,
        voice_summary=result["voice_summary"],
        created_at=assistant_msg.created_at
    )


@app.get("/api/copilot/conversations", response_model=List[schemas.CopilotConversationResponse])
def list_conversations(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(models.CopilotConversation).order_by(models.CopilotConversation.updated_at.desc()).all()


@app.get("/api/copilot/conversations/{conversation_id}", response_model=schemas.CopilotConversationResponse)
def get_conversation(conversation_id: str, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(models.CopilotConversation).filter(models.CopilotConversation.conversation_id == conversation_id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@app.delete("/api/copilot/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(models.CopilotConversation).filter(models.CopilotConversation.conversation_id == conversation_id).delete()
    db.commit()
    return {"status": "Success", "message": "Conversation deleted"}


@app.post("/api/copilot/report", response_model=schemas.CopilotReportResponse)
def create_report(
    req: schemas.CopilotReportCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from app.copilot_engine import generate_report
    report = generate_report(db, req.target_audience, req.report_type)
    return report


@app.get("/api/copilot/reports", response_model=List[schemas.CopilotReportResponse])
def list_reports(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(models.CopilotReport).order_by(models.CopilotReport.created_at.desc()).all()


@app.get("/api/copilot/explain/{employee_id}")
def explain_employee(
    employee_id: str,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from app.copilot_engine import process_copilot_query
    query = f"Explain risk score for {employee_id}"
    res = process_copilot_query(db, query)
    return res


@app.post("/api/copilot/saved-queries", response_model=schemas.CopilotSavedQueryResponse)
def save_query(
    req: schemas.CopilotSavedQueryCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    q = models.CopilotSavedQuery(
        query_text=req.query_text,
        title=req.title,
        created_at=get_ist_time()
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@app.get("/api/copilot/saved-queries", response_model=List[schemas.CopilotSavedQueryResponse])
def get_saved_queries(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(models.CopilotSavedQuery).all()


@app.post("/api/copilot/pinned-insights", response_model=schemas.CopilotPinnedInsightResponse)
def pin_insight(
    req: schemas.CopilotPinnedInsightCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ins = models.CopilotPinnedInsight(
        title=req.title,
        insight_type=req.insight_type,
        content=req.content,
        created_at=get_ist_time()
    )
    db.add(ins)
    db.commit()
    db.refresh(ins)
    return ins


@app.get("/api/copilot/pinned-insights", response_model=List[schemas.CopilotPinnedInsightResponse])
def get_pinned_insights(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(models.CopilotPinnedInsight).all()


# =====================================================================
# DIGITAL TWIN & ATTACK SIMULATION API (PHASE 10)
# =====================================================================

@app.post("/api/simulation/start")
def start_sim(
    req: schemas.SimulationStartRequest, 
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    from app.simulation_lab import start_active_session
    session = start_active_session(db, req.analyst_username)
    simulator.resume_simulator()
    return {"message": "Simulation session initialized", "session_id": session.session_id}


@app.post("/api/simulation/stop")
def stop_sim(
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    from app.simulation_lab import stop_active_session
    stop_active_session(db)
    simulator.pause_simulator()
    return {"message": "Simulation session stopped"}


@app.get("/api/simulation/status", response_model=schemas.SimulationStatusResponse)
def get_sim_status(
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    session = db.query(models.SimulationSession).filter(models.SimulationSession.status == "Running").first()
    from app.simulation_lab import active_attack_threads
    return {
        "session_id": session.session_id if session else None,
        "status": session.status if session else "Stopped",
        "started_at": session.started_at if session else None,
        "events_generated_count": simulator.simulator_state.events_generated_count,
        "eps": simulator.simulator_state.get_eps(),
        "active_attacks_count": len(active_attack_threads)
    }


@app.post("/api/simulation/attack")
def trigger_sim_attack(
    req: schemas.SimulationAttackRequest, 
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    # Check if session is active. If not, start it.
    session = db.query(models.SimulationSession).filter(models.SimulationSession.status == "Running").first()
    if not session:
        from app.simulation_lab import start_active_session
        session = start_active_session(db, "SOC Analyst")
        
    employee = db.query(models.Employee).filter(models.Employee.employee_id == req.employee_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
        
    # Add record to AttackHistory
    hist = models.AttackHistory(
        session_id=session.session_id,
        employee_id=req.employee_id,
        employee_name=employee.name,
        attack_type=req.template_name,
        target_resource=req.target_resource,
        severity=req.severity,
        status="Active",
        started_at=get_ist_time()
    )
    db.add(hist)
    db.commit()
    db.refresh(hist)
    
    # Spawn background thread sequence task
    from app.simulation_lab import run_attack_timeline, active_attack_threads
    task = asyncio.create_task(run_attack_timeline(
        history_id=hist.id,
        employee_id=req.employee_id,
        template_name=req.template_name,
        target_res=req.target_resource,
        severity_set=req.severity,
        duration_mins=req.duration_mins
    ))
    active_attack_threads[hist.id] = task
    
    return {"message": "Attack simulation injected successfully", "history_id": hist.id}


@app.get("/api/simulation/templates", response_model=List[schemas.AttackTemplateResponse])
def get_templates(
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    return db.query(models.AttackTemplate).all()


@app.get("/api/simulation/history", response_model=List[schemas.AttackHistoryResponse])
def get_history(
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    return db.query(models.AttackHistory).order_by(models.AttackHistory.started_at.desc()).all()


@app.get("/api/simulation/replay/{history_id}")
def get_replay_data(
    history_id: int, 
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    replays = db.query(models.SimulationReplayData).filter(
        models.SimulationReplayData.history_id == history_id
    ).order_by(models.SimulationReplayData.event_index.asc()).all()
    
    return [
        {
            "event_index": r.event_index,
            "timestamp": r.timestamp,
            "event_data": json.loads(r.event_data)
        }
        for r in replays
    ]


@app.post("/api/simulation/training", response_model=schemas.TrainingResultResponse)
def submit_training(
    req: schemas.TrainingResultCreate, 
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    res = models.TrainingResult(
        session_id=req.session_id,
        analyst_username=req.analyst_username,
        accuracy=req.accuracy,
        speed_sec=req.speed_sec,
        correct_actions=req.correct_actions,
        incorrect_actions=req.incorrect_actions,
        score=req.score,
        completed_at=get_ist_time()
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return res


@app.get("/api/simulation/reports/{history_id}")
def get_sim_report(
    history_id: int, 
    db: Session = Depends(get_db), 
    user: models.User = Depends(get_current_user)
):
    from app.simulation_lab import compile_post_mortem_report
    return compile_post_mortem_report(db, history_id)


