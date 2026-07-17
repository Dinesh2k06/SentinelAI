import asyncio
import json
import random
import time
from datetime import datetime, timedelta, time as datetime_time
from typing import List, Dict, Optional
from sqlalchemy.orm import Session
from app import models, crud, ai_engine, risk_engine, response_engine
from app.timezone_helper import get_ist_time
from app.database import SessionLocal

# =====================================================================
# SIMULATOR GLOBAL STATE & BROADCASTER
# =====================================================================
class SimulatorState:
    def __init__(self):
        self.is_running: bool = False
        self.speed_factor: float = 1.0
        self.events_generated_count: int = 0
        self.listeners: List[asyncio.Queue] = []
        self.active_ai_count: int = 99
        self.task: Optional[asyncio.Task] = None
        
        # Performance metric: sliding window of actual event timestamps
        self.event_timestamps: List[float] = []

    async def broadcast(self, event_data: dict):
        self.events_generated_count += 1
        
        # Track event time for dynamic EPS
        now = time.time()
        self.event_timestamps.append(now)
        self.prune_timestamps(now)

        # Broadcast non-blocking to avoid slow consumer memory locks
        for queue in list(self.listeners):
            try:
                queue.put_nowait(event_data)
            except asyncio.QueueFull:
                # Evict slow listener to prevent resource leaks
                self.unregister_listener(queue)
            except Exception:
                pass

    def prune_timestamps(self, current_time: float):
        # Keep only timestamps in the last 10 seconds
        cutoff = current_time - 10.0
        self.event_timestamps = [t for t in self.event_timestamps if t >= cutoff]

    def get_eps(self) -> float:
        now = time.time()
        self.prune_timestamps(now)
        # Calculate actual Events Per Second (EPS)
        return len(self.event_timestamps) / 10.0

    def register_listener(self) -> asyncio.Queue:
        # Bounded queue size of 100 to prevent memory exhaustion
        queue = asyncio.Queue(maxsize=100)
        self.listeners.append(queue)
        return queue

    def unregister_listener(self, queue: asyncio.Queue):
        if queue in self.listeners:
            self.listeners.remove(queue)

simulator_state = SimulatorState()

# =====================================================================
# IN-MEMORY ACTIVE SESSION TRACKER
# =====================================================================
# Maps employee_id -> session metadata dict
active_sessions_tracker: Dict[str, dict] = {}

# =====================================================================
# OPERATIONAL VARIABLES & BEHAVIORS
# =====================================================================

ROLES_ACTIVITIES = {
    "Database Administrator": [
        ("Open Database", "Oracle Core DB", 100, 10),
        ("View Customer Record", "Oracle Core DB -> Customer Tables", 50, 5),
        ("Export CSV", "Oracle Core DB -> User Audits Table", 5000, 100),
        ("Download Report", "DB Maintenance Logs", 1000, 20),
        ("Query Table", "Oracle Core DB -> System Configuration", 20, 2),
    ],
    "HR Executive": [
        ("Open Dashboard", "HRMS Portal", 50, 10),
        ("View Employee Record", "HRMS Portal -> Personnel Index", 100, 15),
        ("Access Payroll", "HRMS Portal -> Salaries Database", 500, 50),
        ("Download Report", "Q2 Hiring Projections", 2000, 10),
        ("Export CSV", "Employee Phone Directory", 150, 5),
    ],
    "Finance Officer": [
        ("Open Dashboard", "SAP Financial Ledger", 150, 30),
        ("Approve Transaction", "Core Transaction API -> Swift Gate", 200, 200),
        ("View Customer Record", "Core Banking Database", 60, 5),
        ("Download Report", "Daily Reconciliation PDF", 4500, 250),
        ("Export CSV", "GL Ledger Sheet", 1200, 20),
    ],
    "Loan Officer": [
        ("Open Dashboard", "Loan Approval Portal", 80, 15),
        ("View Customer Record", "Credit History DB -> Scores Table", 300, 20),
        ("Approve Loan", "Loan Approval Portal -> Core Transaction API", 150, 150),
        ("Download Report", "Commercial Mortgages Ledger", 3000, 40),
    ],
    "Network Administrator": [
        ("Connect VPN", "Cisco ASA VPN Gateway", 10, 10),
        ("Open Dashboard", "Cisco Router Config Matrix", 150, 20),
        ("Firewall Change", "Corporate Perimeter Firewall Ruleset", 20, 10),
        ("Idle", "Network Operations Terminal", 0, 0),
    ],
    "Security Analyst": [
        ("Open Dashboard", "Splunk SIEM Enterprise Security", 300, 50),
        ("View Employee Record", "Audit Logs Database", 150, 10),
        ("Download Report", "Monthly Insider Behavior Summary", 8000, 150),
        ("Idle", "Security Analyst Workstation", 0, 0),
    ],
    "Branch Manager": [
        ("Open Dashboard", "Core Banking Portal", 100, 20),
        ("View Customer Record", "Branch Customer Account Profiles", 80, 10),
        ("Download Report", "Teller Operations Performance Report", 1500, 50),
    ],
    "IT Support": [
        ("Connect VPN", "Fortinet Client VPN Gateway", 15, 10),
        ("Open Dashboard", "Active Directory Administration Console", 100, 15),
        ("Create User", "Active Directory -> Personnel Domain", 50, 50),
        ("Change Password", "Active Directory -> Self Service Gate", 5, 5),
    ],
    "Cloud Administrator": [
        ("Open Dashboard", "AWS Management Console", 250, 30),
        ("Open Database", "AWS DynamoDB Console", 100, 10),
        ("Download Report", "S3 Storage Billing Dashboard", 5000, 100),
        ("Query Table", "AWS IAM Permissions Ledger", 50, 5),
    ],
    "Auditor": [
        ("Open Dashboard", "Compliance Documents Vault", 80, 10),
        ("Download Report", "SarbOx Compliance Checklist 2026", 12000, 10),
        ("View Customer Record", "Audit Ledger Database", 200, 20),
        ("Export CSV", "Regulatory Transactions Audit File", 15000, 150),
    ]
}

ATTACK_INJECTIONS = [
    {
        "activity": "Midnight Login",
        "target_resource": "Core Banking API",
        "location": "North Korea",
        "ip_address": "175.45.176.12",
        "device": "Unknown Generic Machine",
        "os": "Kali Linux",
        "browser": "Firefox Developer Edition",
        "is_malicious": True,
        "details": "Operator credentials logged in at 02:45 AM from blocked geolocation block."
    },
    {
        "activity": "Mass Download",
        "target_resource": "Oracle Core DB -> Customer Confidential Tables",
        "is_malicious": True,
        "download_size": 250 * 1024 * 1024,
        "upload_size": 10 * 1024,
        "details": "Massive data export detected from untrusted terminal. Exceeds DBA velocity limit."
    },
    {
        "activity": "Access Payroll",
        "target_resource": "HRMS Portal -> Executives Salaries Ledger",
        "is_malicious": True,
        "details": "Non-HR administrator credentials attempted entry into restricted corporate salary vault."
    },
    {
        "activity": "Privilege Escalation",
        "target_resource": "AWS IAM Console -> Security Policy Root",
        "is_malicious": True,
        "details": "Unauthorized update modifying access permissions for guest node to Full Admin permissions."
    },
    {
        "activity": "Disable Logs",
        "target_resource": "Syslog Daemon Daemon Config",
        "is_malicious": True,
        "details": "Configuration rule modification: stopping security event transmission to SIEM aggregator."
    },
    {
        "activity": "USB Data Copy",
        "target_resource": "Local USB Mass Storage Mount",
        "is_malicious": True,
        "download_size": 85 * 1024 * 1024,
        "upload_size": 85 * 1024 * 1024,
        "details": "Insert USB command executed, followed by direct extraction of active transaction records."
    },
    {
        "activity": "Multiple Failed Login",
        "target_resource": "Active Directory Console",
        "is_malicious": True,
        "details": "4 concurrent authentication failures from unrecognized device, followed by login success."
    }
]

# =====================================================================
# TIMEZONE & SCHEDULE MATCHING
# =====================================================================

def get_employee_local_time(emp: models.Employee) -> datetime_time:
    """Calculates local time for employee (IST)."""
    return get_ist_time().time()

def is_within_working_hours(emp: models.Employee) -> bool:
    """Check if employee is currently during their localized working hours."""
    local_time = get_employee_local_time(emp)
    try:
        start_h, start_m = map(int, emp.working_hours_start.split(":"))
        end_h, end_m = map(int, emp.working_hours_end.split(":"))
        
        start = datetime_time(start_h, start_m)
        end = datetime_time(end_h, end_m)
        
        if start <= end:
            return start <= local_time <= end
        else:  # Overnight shift
            return local_time >= start or local_time <= end
    except Exception:
        return datetime_time(8, 0) <= local_time <= datetime_time(18, 0)

# =====================================================================
# EVENT CREATOR LOGIC (THREAD SAFE)
# =====================================================================

def generate_employee_event(db: Session, employee: models.Employee, is_malicious: bool = False, attack_type: Optional[str] = None) -> Optional[models.Event]:
    emp_id = employee.employee_id

    # Zero Trust Interception Check
    from app import response_engine
    if response_engine.get_employee_restriction_status(emp_id) == "Locked":
        db_event = models.Event(
            timestamp=get_ist_time(),
            employee_id=employee.employee_id,
            role=employee.role,
            department=employee.department,
            device=employee.preferred_device or "ThinkPad Workstation",
            os="Windows 11 Enterprise",
            browser="Chrome",
            location=employee.office_location or "HQ Command Center",
            ip_address="10.150.1.25",
            activity="Blocked Session Execution Attempt",
            target_resource="SentinelAI Zero Trust Gate",
            download_size=0,
            upload_size=0,
            session_id="sess_locked_" + emp_id,
            is_malicious=True
        )
        db.add(db_event)
        db.commit()
        db.refresh(db_event)
        
        crud.create_audit_log(
            db, 
            user_id=employee.user_id,
            email=f"{employee.employee_id.lower()}@sentinelai.bank",
            event_type="Active Interception Blocked",
            status="Failed",
            details=f"Zero Trust Gate intercepted session attempt for locked Operator: {employee.name}",
            ip_address="10.150.1.25",
            user_agent="Chrome (Windows 11 Enterprise)"
        )
        return db_event

    session_data = active_sessions_tracker.get(emp_id)

    # 1. Evaluate Session Transitions (Logins / Logouts / Activities)
    activity = "Idle"
    target = "Workstation"
    dl, ul = 0, 0
    is_mal = is_malicious
    details = ""

    # Geolocation / Device configs
    location = employee.office_location or "New York Branch"
    
    if employee.devices:
        device_obj = random.choice(employee.devices)
        device_name = device_obj.device_name
        os = device_obj.os
        browser = device_obj.browser
        ip = device_obj.ip_address
    else:
        device_name = employee.preferred_device or "ThinkPad Workstation"
        os = "Windows 11 Enterprise"
        browser = "Chrome Browser"
        ip = "10.150.1." + str(random.randint(10, 254))

    # A. Check Shift expiry to force logical logouts
    in_shift = is_within_working_hours(employee)
    
    if session_data and not in_shift and not is_malicious:
        # Shift ended: Log out
        activity = "Logout"
        target = "Console Node Session"
        session_id = session_data["session_id"]
        ip = session_data["ip"]
        device_name = session_data["device"]
        os = session_data["os"]
        browser = session_data["browser"]
        location = session_data["location"]
        details = f"Employee {employee.name} shift ended. Session closed automatically."
        
        # Clean session
        active_sessions_tracker.pop(emp_id, None)
    
    # B. User is offline, and no session exists -> Return None
    elif not session_data and not in_shift and not is_malicious:
        return None

    # C. Establish new session (Login)
    elif not session_data:
        activity = "Login"
        target = "Gateway Controller Console"
        session_id = "sess_" + "".join(random.choice("0123456789abcdef") for _ in range(16))
        details = f"Secure login session established for {employee.name}."
        
        # Register in tracker
        active_sessions_tracker[emp_id] = {
            "session_id": session_id,
            "ip": ip,
            "device": device_name,
            "os": os,
            "browser": browser,
            "location": location,
            "login_time": get_ist_time()
        }
        
    # D. Existing session -> Choose to logout or execute standard activity
    else:
        session_id = session_data["session_id"]
        ip = session_data["ip"]
        device_name = session_data["device"]
        os = session_data["os"]
        browser = session_data["browser"]
        location = session_data["location"]

        # Randomly choose logout (e.g. 8% chance per cycle)
        if random.random() < 0.08 and not is_malicious:
            activity = "Logout"
            target = "Console Node Session"
            details = f"Access session terminated cleanly by {employee.name}."
            active_sessions_tracker.pop(emp_id, None)
        else:
            # Normal activity matching role behaviors
            if is_malicious:
                if attack_type:
                    matches = [a for a in ATTACK_INJECTIONS if a["activity"].lower() == attack_type.lower()]
                    attack = matches[0] if matches else random.choice(ATTACK_INJECTIONS)
                else:
                    attack = random.choice(ATTACK_INJECTIONS)
                activity = attack["activity"]
                target = attack["target_resource"]
                dl = attack.get("download_size", random.randint(10 * 1024, 100 * 1024))
                ul = attack.get("upload_size", random.randint(5 * 1024, 50 * 1024))
                
                # Malicious injections skew standard parameters
                location = attack.get("location", location)
                ip = attack.get("ip_address", ip)
                device_name = attack.get("device", device_name)
                os = attack.get("os", os)
                browser = attack.get("browser", browser)
                details = attack.get("details", "Suspicious privilege access patterns detected.")
            else:
                role_activities = ROLES_ACTIVITIES.get(employee.role, [("Idle", "Workstation", 0, 0)])
                act_tuple = random.choice(role_activities)
                activity, target, dl_kb, ul_kb = act_tuple
                
                dl = int(dl_kb * random.uniform(0.8, 1.2) * 1024)
                ul = int(ul_kb * random.uniform(0.8, 1.2) * 1024)
                details = f"Employee {employee.name} executing standard operational activity: {activity}."

    db_event = models.Event(
        timestamp=get_ist_time(),
        employee_id=employee.employee_id,
        role=employee.role,
        department=employee.department,
        device=device_name,
        os=os,
        browser=browser,
        location=location,
        ip_address=ip,
        activity=activity,
        target_resource=target,
        download_size=dl,
        upload_size=ul,
        session_id=session_id,
        is_malicious=is_mal
    )
    db.add(db_event)
    db.commit()
    db.refresh(db_event)

    try:
        ai_engine.process_event(db, db_event)
        risk_engine.evaluate_risk(db, db_event)
        
        # Pull latest dynamic risk score and trigger Zero Trust Adaptive Response
        risk_profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == db_event.employee_id).first()
        risk_score = risk_profile.current_score if risk_profile else 10.0
        response_engine.evaluate_and_respond(db, db_event.employee_id, risk_score, db_event)
    except Exception as ai_err:
        print(f"AI Behavior baseline modeling pipeline exception: {ai_err}")

    # 3. Security audits for malicious threats
    if is_mal:
        crud.create_audit_log(
            db, 
            user_id=employee.user_id,
            email=f"{employee.employee_id.lower()}@sentinelai.bank",
            event_type="Insider Security Event Triggered",
            status="Failed",
            details=f"SIMULATOR INCIDENT RECORDED: {activity} on {target} by {employee.name} ({employee.employee_id}). details: {details}",
            ip_address=ip,
            user_agent=f"{browser} ({os})"
        )
    
    return db_event

# =====================================================================
# SIMULATOR SCHEDULER (NON-BLOCKING WORKER)
# =====================================================================

def execute_simulation_tick() -> Optional[dict]:
    """Synchronous simulation worker executing database actions.
    Runs inside thread executors via asyncio.to_thread.
    """
    db = SessionLocal()
    try:
        # Fetch cached employees
        employees = db.query(models.Employee).all()
        if not employees:
            return None
            
        # 1. 7% threat injection odds
        is_threat = random.random() < 0.07
        selected_emp = None
        
        if is_threat:
            selected_emp = random.choice(employees)
        else:
            # Check local working hour shifts
            for _ in range(15):
                candidate = random.choice(employees)
                if is_within_working_hours(candidate):
                    selected_emp = candidate
                    break
            
            # Shift rotators backup if everyone is asleep
            if not selected_emp:
                shift_workers = [e for e in employees if e.role in ["Security Analyst", "IT Support", "Network Administrator"]]
                selected_emp = random.choice(shift_workers) if shift_workers else random.choice(employees)

        if selected_emp:
            event = generate_employee_event(db, selected_emp, is_malicious=is_threat)
            if event:
                return {
                    "id": event.id,
                    "timestamp": event.timestamp.isoformat(),
                    "employee_id": event.employee_id,
                    "name": selected_emp.name,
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
    except Exception as e:
        print(f"Error executing simulator loop tick: {e}")
    finally:
        db.close()
    return None

async def run_simulation_loop():
    print("SentinelAI Simulator Loop started on Thread Executor.")
    while True:
        try:
            if simulator_state.is_running:
                # Dispatch blocking DB query/commits to Thread Pool Executor
                payload = await asyncio.to_thread(execute_simulation_tick)
                if payload:
                    await simulator_state.broadcast(payload)
            
            base_sleep = random.uniform(2.0, 5.0)
            sleep_time = max(0.05, base_sleep / simulator_state.speed_factor)
            await asyncio.sleep(sleep_time)
        except Exception as loop_err:
            print(f"Async simulator loop exception: {loop_err}")
            await asyncio.sleep(3.0)

# =====================================================================
# SIMULATOR STATE MODIFIERS
# =====================================================================

def start_simulator():
    if not simulator_state.task or simulator_state.task.done():
        simulator_state.is_running = True
        simulator_state.task = asyncio.create_task(run_simulation_loop())
        print("SentinelAI Simulator background worker initialized.")

def pause_simulator():
    simulator_state.is_running = False

def resume_simulator():
    simulator_state.is_running = True

def stop_simulator():
    simulator_state.is_running = False
    active_sessions_tracker.clear()

async def inject_attack_manually(db: Session, attack_type: Optional[str] = None) -> Optional[dict]:
    """Force injects a thread-safe malicious threat entry."""
    def worker():
        employees = db.query(models.Employee).all()
        if not employees:
            return None
        emp = random.choice(employees)
        event = generate_employee_event(db, emp, is_malicious=True, attack_type=attack_type)
        if event:
            return (emp.name, event)
        return None

    res = await asyncio.to_thread(worker)
    if res:
        name, event = res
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
        await simulator_state.broadcast(payload)
        return payload
    return None

async def generate_n_events_fast(db: Session, count: int) -> List[dict]:
    """Generates bulk events on a background thread for testing logs."""
    def worker():
        employees = db.query(models.Employee).all()
        if not employees:
            return []
        
        events = []
        for _ in range(count):
            is_threat = random.random() < 0.07
            emp = random.choice(employees)
            evt = generate_employee_event(db, emp, is_malicious=is_threat)
            if evt:
                events.append((emp.name, evt))
        return events

    results = await asyncio.to_thread(worker)
    payloads = []
    for name, event in results:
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
        await simulator_state.broadcast(payload)
        payloads.append(payload)
    return payloads
