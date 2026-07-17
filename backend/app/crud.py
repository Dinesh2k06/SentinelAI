from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from app.timezone_helper import get_ist_time
from typing import Optional, List
from app import models, auth

# User operations
def get_user_by_email(db: Session, email: str) -> Optional[models.User]:
    return db.query(models.User).filter(models.User.email == email).first()

def increment_failed_attempts(db: Session, user: models.User):
    user.failed_login_attempts += 1
    # Check if we need to lock the account (e.g. 5 attempts)
    if user.failed_login_attempts >= 5:
        user.is_locked = True
        user.locked_until = get_ist_time() + timedelta(minutes=15)
    db.commit()
    db.refresh(user)

def reset_failed_attempts(db: Session, user: models.User):
    user.failed_login_attempts = 0
    user.is_locked = False
    user.locked_until = None
    db.commit()
    db.refresh(user)

def lock_user(db: Session, user: models.User, minutes: int = 15):
    user.is_locked = True
    user.locked_until = get_ist_time() + timedelta(minutes=minutes)
    db.commit()
    db.refresh(user)

def update_user_password(db: Session, user: models.User, new_password_hash: str):
    user.hashed_password = new_password_hash
    user.password_changed_at = get_ist_time()
    # If the account was locked, reset it upon a successful password change
    user.is_locked = False
    user.locked_until = None
    user.failed_login_attempts = 0
    db.commit()
    db.refresh(user)

# OTP operations
def create_otp(db: Session, user_id: int, code: str, expires_in_seconds: int = 300) -> models.OTPRecord:
    # First invalidate previous active OTPs for the user
    db.query(models.OTPRecord).filter(
        models.OTPRecord.user_id == user_id, 
        models.OTPRecord.is_used == False
    ).update({"is_used": True})
    
    expires_at = get_ist_time() + timedelta(seconds=expires_in_seconds)
    otp = models.OTPRecord(
        user_id=user_id,
        code=code,
        expires_at=expires_at,
        is_used=False,
        attempts=0
    )
    db.add(otp)
    db.commit()
    db.refresh(otp)
    return otp

def get_active_otp(db: Session, user_id: int) -> Optional[models.OTPRecord]:
    return db.query(models.OTPRecord).filter(
        models.OTPRecord.user_id == user_id,
        models.OTPRecord.is_used == False,
        models.OTPRecord.expires_at > get_ist_time()
    ).order_by(models.OTPRecord.created_at.desc()).first()

def increment_otp_attempts(db: Session, otp: models.OTPRecord):
    otp.attempts += 1
    if otp.attempts >= 3:
        otp.is_used = True  # Invalidate after 3 failed attempts
    db.commit()
    db.refresh(otp)

def mark_otp_used(db: Session, otp: models.OTPRecord):
    otp.is_used = True
    db.commit()
    db.refresh(otp)

# Device operations
def create_trusted_device(db: Session, user_id: int, fingerprint: str, device_name: str) -> models.TrustedDevice:
    # Check if it already exists
    device = db.query(models.TrustedDevice).filter(
        models.TrustedDevice.user_id == user_id,
        models.TrustedDevice.device_fingerprint == fingerprint
    ).first()
    
    if device:
        device.last_used_at = get_ist_time()
        device.trusted_name = device_name
    else:
        device = models.TrustedDevice(
            user_id=user_id,
            device_fingerprint=fingerprint,
            trusted_name=device_name,
            trusted_at=get_ist_time(),
            last_used_at=get_ist_time()
        )
        db.add(device)
    db.commit()
    db.refresh(device)
    return device

def is_device_trusted(db: Session, user_id: int, fingerprint: str) -> bool:
    device = db.query(models.TrustedDevice).filter(
        models.TrustedDevice.user_id == user_id,
        models.TrustedDevice.device_fingerprint == fingerprint
    ).first()
    if device:
        # Update last used
        device.last_used_at = get_ist_time()
        db.commit()
        return True
    return False

def get_trusted_devices_for_user(db: Session, user_id: int) -> List[models.TrustedDevice]:
    return db.query(models.TrustedDevice).filter(models.TrustedDevice.user_id == user_id).all()

# Session operations
def create_session(db: Session, user_id: int, token: str, expires_in_days: int = 7, user_agent: str = None, ip_address: str = None) -> models.Session:
    expires_at = get_ist_time() + timedelta(days=expires_in_days)
    session = models.Session(
        user_id=user_id,
        token=token,
        expires_at=expires_at,
        is_active=True,
        user_agent=user_agent,
        ip_address=ip_address
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session

def get_active_session(db: Session, token: str) -> Optional[models.Session]:
    return db.query(models.Session).filter(
        models.Session.token == token,
        models.Session.is_active == True,
        models.Session.expires_at > get_ist_time()
    ).first()

def invalidate_session(db: Session, token: str):
    session = db.query(models.Session).filter(models.Session.token == token).first()
    if session:
        session.is_active = False
        db.commit()

def invalidate_all_sessions(db: Session, user_id: int):
    db.query(models.Session).filter(
        models.Session.user_id == user_id,
        models.Session.is_active == True
    ).update({"is_active": False})
    db.commit()

def get_sessions_for_user(db: Session, user_id: int) -> List[models.Session]:
    return db.query(models.Session).filter(
        models.Session.user_id == user_id,
        models.Session.expires_at > get_ist_time()
    ).all()

# Audit Log operations
def create_audit_log(
    db: Session, 
    user_id: Optional[int], 
    email: str, 
    event_type: str, 
    status: str, 
    details: Optional[str] = None, 
    ip_address: Optional[str] = None, 
    user_agent: Optional[str] = None
) -> models.AuditLog:
    log = models.AuditLog(
        user_id=user_id,
        email=email,
        event_type=event_type,
        status=status,
        details=details,
        ip_address=ip_address,
        user_agent=user_agent
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log

def get_audit_logs_for_user(db: Session, email: str) -> List[models.AuditLog]:
    return db.query(models.AuditLog).filter(models.AuditLog.email == email).order_by(models.AuditLog.created_at.desc()).limit(100).all()
