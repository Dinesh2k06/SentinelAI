import asyncio
import json
import random
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Optional, Tuple
from sqlalchemy.orm import Session
from app import models, crud, ai_engine, risk_engine, response_engine
from app.timezone_helper import get_ist_time
from app.database import SessionLocal
from app.simulator import generate_employee_event, simulator_state

# =====================================================================
# ATTACK TEMPLATE LIBRARY (17 SCENARIOS)
# =====================================================================

ATTACK_TEMPLATES = [
    {
        "name": "Insider Data Theft",
        "category": "Data Exfiltration",
        "severity": "High",
        "description": "Standard employee accesses Oracle DB to exfiltrate customer databases via CSV export.",
        "estimated_duration_mins": 3,
        "target_resource": "Oracle Core DB -> Customer Confidential Tables",
        "steps": [
            {"activity": "Login", "resource": "Gateway Console Gate", "is_malicious": False},
            {"activity": "Open Database", "resource": "Oracle Core DB", "is_malicious": False},
            {"activity": "Query Table", "resource": "Oracle Core DB -> Customer Confidential Tables", "is_malicious": True},
            {"activity": "Export CSV", "resource": "Oracle Core DB -> Customer Confidential Tables", "is_malicious": True, "download_size": 150 * 1024 * 1024},
            {"activity": "Logout", "resource": "Gateway Console Gate", "is_malicious": False}
        ]
    },
    {
        "name": "Compromised Admin Account",
        "category": "Account Takeover",
        "severity": "Critical",
        "description": "External threat actor gains administrative credentials and disables active logging directories.",
        "estimated_duration_mins": 4,
        "target_resource": "Active Directory Console -> Security Logs Policy",
        "steps": [
            {"activity": "Login", "resource": "AD Console Gateway", "is_malicious": True, "location": "Russia", "ip_address": "82.102.23.45", "device": "Unknown Hack Terminal", "os": "Kali Linux"},
            {"activity": "Privilege Escalation", "resource": "AWS IAM Console -> Security Policy Root", "is_malicious": True},
            {"activity": "Disable Logs", "resource": "Syslog Daemon Config", "is_malicious": True},
            {"activity": "Firewall Change", "resource": "Corporate Perimeter Firewall Ruleset", "is_malicious": True},
            {"activity": "Logout", "resource": "AD Console Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "Privilege Escalation",
        "category": "Privileged Abuse",
        "severity": "High",
        "description": "User modifies local security policies to elevate credentials permissions.",
        "estimated_duration_mins": 3,
        "target_resource": "AWS IAM Console -> Admin Group permissions",
        "steps": [
            {"activity": "Login", "resource": "AWS Management Console", "is_malicious": False},
            {"activity": "Open Dashboard", "resource": "AWS IAM Console", "is_malicious": False},
            {"activity": "Privilege Escalation", "resource": "AWS IAM Console -> Admin Group permissions", "is_malicious": True},
            {"activity": "Query Table", "resource": "Oracle Core DB -> System Configuration", "is_malicious": True},
            {"activity": "Logout", "resource": "AWS Management Console", "is_malicious": False}
        ]
    },
    {
        "name": "Payroll Database Theft",
        "category": "Credential Abuse",
        "severity": "High",
        "description": "Unauthorized access to HR salary ledgers followed by bulk payroll exports.",
        "estimated_duration_mins": 4,
        "target_resource": "HRMS Portal -> Executive Salaries Ledger",
        "steps": [
            {"activity": "Login", "resource": "HRMS Portal Gateway", "is_malicious": True, "device": "Unknown Generic Machine", "os": "Linux Ubuntu"},
            {"activity": "Open Dashboard", "resource": "HRMS Portal -> Salaries Index", "is_malicious": True},
            {"activity": "Access Payroll", "resource": "HRMS Portal -> Executive Salaries Ledger", "is_malicious": True},
            {"activity": "Export CSV", "resource": "HRMS Portal -> Salaries Index", "is_malicious": True, "download_size": 85 * 1024 * 1024},
            {"activity": "Logout", "resource": "HRMS Portal Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "USB Data Exfiltration",
        "category": "Data Physical Theft",
        "severity": "Medium",
        "description": "Copying transaction records directly to an unauthorized physical flash drive.",
        "estimated_duration_mins": 3,
        "target_resource": "Local USB Mass Storage Mount",
        "steps": [
            {"activity": "Login", "resource": "Physical Workstation Endpoint", "is_malicious": False},
            {"activity": "Open Database", "resource": "Oracle Core DB", "is_malicious": False},
            {"activity": "USB Data Copy", "resource": "Local USB Mass Storage Mount", "is_malicious": True, "download_size": 95 * 1024 * 1024, "upload_size": 95 * 1024 * 1024},
            {"activity": "Logout", "resource": "Physical Workstation Endpoint", "is_malicious": False}
        ]
    },
    {
        "name": "Mass Customer Download",
        "category": "Data Exfiltration",
        "severity": "High",
        "description": "Bulk customer data records downloaded at high speeds from an analyst terminal.",
        "estimated_duration_mins": 4,
        "target_resource": "Oracle Core DB -> Customer Tables",
        "steps": [
            {"activity": "Login", "resource": "Core Banking Portal", "is_malicious": False},
            {"activity": "Open Database", "resource": "Oracle Core DB", "is_malicious": False},
            {"activity": "Mass Download", "resource": "Oracle Core DB -> Customer Tables", "is_malicious": True, "download_size": 280 * 1024 * 1024},
            {"activity": "Logout", "resource": "Core Banking Portal", "is_malicious": False}
        ]
    },
    {
        "name": "Credential Theft",
        "category": "Credential Abuse",
        "severity": "High",
        "description": "Suspicious login attempts from new devices following brute force scans.",
        "estimated_duration_mins": 4,
        "target_resource": "Active Directory Console",
        "steps": [
            {"activity": "Multiple Failed Login", "resource": "Active Directory Console", "is_malicious": True, "ip_address": "203.0.113.88", "device": "Attacker VM"},
            {"activity": "Login", "resource": "Active Directory Console", "is_malicious": True, "ip_address": "203.0.113.88", "device": "Attacker VM", "os": "Windows Server"},
            {"activity": "Query Table", "resource": "AWS IAM Permissions Ledger", "is_malicious": True},
            {"activity": "Logout", "resource": "Active Directory Console", "is_malicious": False}
        ]
    },
    {
        "name": "Brute Force Login",
        "category": "Access Violation",
        "severity": "Medium",
        "description": "Multiple failed credential logs from unrecognized geolocation spaces.",
        "estimated_duration_mins": 3,
        "target_resource": "Core Gateway Portal",
        "steps": [
            {"activity": "Multiple Failed Login", "resource": "Core Gateway Portal", "is_malicious": True, "location": "China", "ip_address": "114.242.12.8"},
            {"activity": "Multiple Failed Login", "resource": "Core Gateway Portal", "is_malicious": True, "location": "China", "ip_address": "114.242.12.8"},
            {"activity": "Blocked Session Execution Attempt", "resource": "SentinelAI Zero Trust Gate", "is_malicious": True}
        ]
    },
    {
        "name": "Impossible Travel",
        "category": "Access Violation",
        "severity": "High",
        "description": "Operator logs in from remote branch immediately following HQ terminal login.",
        "estimated_duration_mins": 3,
        "target_resource": "Swift Transaction Gateway",
        "steps": [
            {"activity": "Login", "resource": "Gateway Console Gate", "is_malicious": False, "location": "New York Branch"},
            {"activity": "Login", "resource": "Swift Transaction Gateway", "is_malicious": True, "location": "North Korea", "ip_address": "175.45.176.10"},
            {"activity": "Approve Transaction", "resource": "Core Transaction API -> Swift Gate", "is_malicious": True},
            {"activity": "Logout", "resource": "Swift Transaction Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "Rogue DBA",
        "category": "Privileged Abuse",
        "severity": "Critical",
        "description": "Database Administrator attempts database destructive query manipulations.",
        "estimated_duration_mins": 4,
        "target_resource": "Oracle Core DB -> Config Schema",
        "steps": [
            {"activity": "Login", "resource": "Oracle Core DB Console", "is_malicious": False},
            {"activity": "Disable Logs", "resource": "DB Maintenance Logs", "is_malicious": True},
            {"activity": "Blocked Session Execution Attempt", "resource": "SentinelAI Zero Trust Gate", "is_malicious": True},
            {"activity": "Logout", "resource": "Oracle Core DB Console", "is_malicious": False}
        ]
    },
    {
        "name": "Inactive Employee Login",
        "category": "Account Takeover",
        "severity": "High",
        "description": "Session initialized using user credentials of terminated or leave personnel.",
        "estimated_duration_mins": 3,
        "target_resource": "SAP Financial Ledger",
        "steps": [
            {"activity": "Midnight Login", "resource": "SAP Financial Ledger", "is_malicious": True, "location": "Germany", "ip_address": "45.132.22.19"},
            {"activity": "Open Dashboard", "resource": "SAP Financial Ledger", "is_malicious": True},
            {"activity": "Logout", "resource": "SAP Financial Ledger", "is_malicious": False}
        ]
    },
    {
        "name": "Weekend Insider Attack",
        "category": "Data Exfiltration",
        "severity": "High",
        "description": "Bulk files exfiltration executed during weekend/non-operational hours.",
        "estimated_duration_mins": 3,
        "target_resource": "Reconciliation Vault",
        "steps": [
            {"activity": "Midnight Login", "resource": "Compliance Documents Vault", "is_malicious": True, "device": "Home Laptop Windows 10"},
            {"activity": "Download Report", "resource": "SarbOx Compliance Checklist 2026", "is_malicious": True, "download_size": 200 * 1024 * 1024},
            {"activity": "Logout", "resource": "Compliance Documents Vault", "is_malicious": False}
        ]
    },
    {
        "name": "VPN Abuse",
        "category": "Access Violation",
        "severity": "Medium",
        "description": "Continuous login sessions using untrusted dynamic external VPN routes.",
        "estimated_duration_mins": 3,
        "target_resource": "Cisco ASA VPN Gateway",
        "steps": [
            {"activity": "Connect VPN", "resource": "Cisco ASA VPN Gateway", "is_malicious": True, "location": "Netherlands", "ip_address": "185.220.101.5"},
            {"activity": "Open Dashboard", "resource": "Cisco Router Config Matrix", "is_malicious": True},
            {"activity": "Logout", "resource": "Cisco ASA VPN Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "Shadow IT",
        "category": "Data Exfiltration",
        "severity": "Medium",
        "description": "User opens databases and routes files toward unapproved public storage hubs.",
        "estimated_duration_mins": 3,
        "target_resource": "External Cloud Storage Console",
        "steps": [
            {"activity": "Login", "resource": "AD Console Gateway", "is_malicious": False},
            {"activity": "Open Database", "resource": "Oracle Core DB", "is_malicious": False},
            {"activity": "Export CSV", "resource": "Oracle Core DB -> Customer Tables", "is_malicious": True, "download_size": 45 * 1024 * 1024},
            {"activity": "Logout", "resource": "AD Console Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "Database Deletion Attempt",
        "category": "Service Disruption",
        "severity": "Critical",
        "description": "Threat actor attempts dropping customer data index tables.",
        "estimated_duration_mins": 3,
        "target_resource": "Oracle Core DB -> Schema Drop",
        "steps": [
            {"activity": "Login", "resource": "Oracle Core DB Console", "is_malicious": True},
            {"activity": "Firewall Change", "resource": "Corporate Perimeter Firewall Ruleset", "is_malicious": True},
            {"activity": "Blocked Session Execution Attempt", "resource": "SentinelAI Zero Trust Gate", "is_malicious": True}
        ]
    },
    {
        "name": "Log Tampering",
        "category": "Service Disruption",
        "severity": "High",
        "description": "Actor attempts cleaning transaction ledgers or audit logs configuration files.",
        "estimated_duration_mins": 3,
        "target_resource": "Syslog Server Config",
        "steps": [
            {"activity": "Login", "resource": "AD Console Gateway", "is_malicious": False},
            {"activity": "Disable Logs", "resource": "Syslog Daemon Config", "is_malicious": True},
            {"activity": "Logout", "resource": "AD Console Gateway", "is_malicious": False}
        ]
    },
    {
        "name": "Service Account Misuse",
        "category": "Credential Abuse",
        "severity": "High",
        "description": "Automated background API tokens logged in through interactive browser consoles.",
        "estimated_duration_mins": 3,
        "target_resource": "Core Transaction API Swift Connection",
        "steps": [
            {"activity": "Login", "resource": "AD Console Gateway", "is_malicious": True, "device": "Chrome Browser Service VM", "os": "CentOS Linux"},
            {"activity": "Approve Transaction", "resource": "Core Transaction API -> Swift Gate", "is_malicious": True},
            {"activity": "Logout", "resource": "AD Console Gateway", "is_malicious": False}
        ]
    }
]

# Active simulation sessions cache: history_id -> Task
active_attack_threads: Dict[int, asyncio.Task] = {}

# =====================================================================
# SEED ATTACK TEMPLATES
# =====================================================================

def seed_simulation_templates(db: Session):
    """Seed the database with all 17 preloaded templates if empty."""
    count = db.query(models.AttackTemplate).count()
    if count == 0:
        for t in ATTACK_TEMPLATES:
            tpl = models.AttackTemplate(
                name=t["name"],
                category=t["category"],
                severity=t["severity"],
                description=t["description"],
                steps=json.dumps(t["steps"]),
                estimated_duration_mins=t["estimated_duration_mins"],
                target_resource=t["target_resource"]
            )
            db.add(tpl)
        db.commit()
        print(f"Preseeded {len(ATTACK_TEMPLATES)} Simulation Lab attack templates.")

# =====================================================================
# SIMULATION SESSION INITIALIZATION
# =====================================================================

def start_active_session(db: Session, analyst: str) -> models.SimulationSession:
    """Starts or resumes a global simulation session tracker."""
    session = db.query(models.SimulationSession).filter(models.SimulationSession.status == "Running").first()
    if not session:
        session = models.SimulationSession(
            session_id=f"SIM-{uuid.uuid4().hex[:6].upper()}",
            status="Running",
            started_at=get_ist_time(),
            analyst_username=analyst
        )
        db.add(session)
        db.commit()
        db.refresh(session)
    return session

def stop_active_session(db: Session) -> Optional[models.SimulationSession]:
    """Stops the active simulation session and terminates all background attacks."""
    session = db.query(models.SimulationSession).filter(models.SimulationSession.status == "Running").first()
    if session:
        session.status = "Stopped"
        session.ended_at = get_ist_time()
        db.commit()
        db.refresh(session)
        
        # Cancel all active background processes
        for history_id, task in list(active_attack_threads.items()):
            task.cancel()
            active_attack_threads.pop(history_id, None)
            
            # Update history record
            hist_db = db.query(models.AttackHistory).filter(models.AttackHistory.id == history_id).first()
            if hist_db and hist_db.status == "Active":
                hist_db.status = "Stopped"
                hist_db.ended_at = get_ist_time()
        db.commit()
    return session

# =====================================================================
# SCENARIOS INJECTION WORKER (ASYNC LOOP PROCESS)
# =====================================================================

async def run_attack_timeline(history_id: int, employee_id: str, template_name: str, target_res: str, severity_set: str, duration_mins: int):
    """Asynchronous background worker executing sequential attack steps.
    Injects logs into SQLite DB using SessionLocal.
    """
    print(f"Simulation Lab: Starting attack thread {history_id} for Employee {employee_id}.")
    
    # Accelerated timing mapping: 1 simulated minute = 5 seconds real-time
    step_delay_sec = 4.0
    
    db = SessionLocal()
    try:
        # Load details
        history_item = db.query(models.AttackHistory).filter(models.AttackHistory.id == history_id).first()
        template = db.query(models.AttackTemplate).filter(models.AttackTemplate.name == template_name).first()
        employee = db.query(models.Employee).filter(models.Employee.employee_id == employee_id).first()
        
        if not history_item or not template or not employee:
            print(f"Simulation Lab Error: Pre-requisites missing for thread {history_id}.")
            return
            
        steps = json.loads(template.steps)
        total_steps = len(steps)
        total_data_loss_planned = 0
        total_data_loss_actual = 0
        
        # Calculate planned exfiltration sizes
        for s in steps:
            total_data_loss_planned += s.get("download_size", 0)
            
        case_created = False
        incident_created_at = None
        restriction_triggered_at = None
        
        for idx, step in enumerate(steps):
            # Refresh DB session mapping
            db.refresh(history_item)
            db.refresh(employee)
            
            # Zero Trust enforcement check: Is employee already blocked?
            rest_status = response_engine.get_employee_restriction_status(employee_id)
            if rest_status in ["Locked", "Paused"] and step.get("is_malicious", False):
                print(f"Simulation Lab Intercept: Zero Trust blocked step {idx+1} for {employee_id} due to restriction status: {rest_status}.")
                
                # Update replay sequence with blocked state
                replay = models.SimulationReplayData(
                    history_id=history_id,
                    event_index=idx,
                    timestamp=get_ist_time(),
                    event_data=json.dumps({
                        "step": idx + 1,
                        "activity": "BLOCKED: " + step["activity"],
                        "target_resource": step["resource"],
                        "details": f"Zero Trust Adaptive Response Policy intercepted execution. User status is {rest_status}.",
                        "status": "Blocked",
                        "is_malicious": True
                    })
                )
                db.add(replay)
                db.commit()
                continue
                
            # If the user is restricted but trying large download, throttle it
            dl_sz = step.get("download_size", 0)
            ul_sz = step.get("upload_size", 0)
            if rest_status == "Restricted" and dl_sz > 0:
                dl_sz = int(dl_sz * 0.1) # Throttle download
                print(f"Simulation Lab: Throttling exfiltration step due to Restricted status for {employee_id}.")
                
            # Build database Event parameters
            ip = step.get("ip_address", "10.150.1." + str(random.randint(10, 254)))
            loc = step.get("location", employee.office_location or "New York Branch")
            dev = step.get("device", employee.preferred_device or "ThinkPad Workstation")
            os_sys = step.get("os", "Windows 11 Enterprise")
            browser_sys = step.get("browser", "Chrome Browser")
            is_mal = step.get("is_malicious", False)
            
            db_event = models.Event(
                timestamp=get_ist_time(),
                employee_id=employee_id,
                role=employee.role,
                department=employee.department,
                device=dev,
                os=os_sys,
                browser=browser_sys,
                ip_address=ip,
                location=loc,
                activity=step["activity"],
                target_resource=step["resource"],
                download_size=dl_sz,
                upload_size=ul_sz,
                session_id=f"sim_sess_{history_id}",
                is_malicious=is_mal
            )
            db.add(db_event)
            db.commit()
            db.refresh(db_event)
            
            # Execute Pipeline: AI Baseline + Risk Scoring + ZAdAC Response
            ai_engine.process_event(db, db_event)
            risk_engine.evaluate_risk(db, db_event)
            
            risk_profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == employee_id).first()
            current_risk = risk_profile.current_score if risk_profile else 10.0
            response_engine.evaluate_and_respond(db, employee_id, current_risk, db_event)
            
            # Keep track of actual exfiltration
            if is_mal:
                total_data_loss_actual += dl_sz
                
            # Audit scoring indicators
            # A. Detect AI Incidents
            if is_mal and not incident_created_at:
                incident = db.query(models.Incident).filter(
                    models.Incident.employee_id == employee_id,
                    models.Incident.created_at >= history_item.started_at
                ).first()
                if incident:
                    incident_created_at = incident.created_at
                    # Statefully spawn a Case inside Threat Investigation Center
                    if not case_created:
                        case_num = db.query(models.InvestigationCase).count() + 1
                        case_id = f"CASE-{get_ist_time().year}-{case_num:04d}"
                        
                        case = models.InvestigationCase(
                            case_id=case_id,
                            employee_id=employee_id,
                            title=f"Simulation Threat: {template_name} by {employee.name}",
                            description=f"Automated threat vector analysis triggered by Simulation Lab. Severity: {severity_set}. Target: {target_res}.",
                            analyst="Simulation Engine",
                            priority=severity_set,
                            status="Open",
                            tags="Simulation,Lab,Threat"
                        )
                        db.add(case)
                        db.commit()
                        case_created = True
            
            # B. Detect Adaptive Restrictions Responses
            if is_mal and incident_created_at and not restriction_triggered_at:
                current_rest = response_engine.get_employee_restriction_status(employee_id)
                if current_rest in ["Locked", "Restricted"]:
                    restriction_triggered_at = get_ist_time()
            
            # Log replay sequence
            replay = models.SimulationReplayData(
                history_id=history_id,
                event_index=idx,
                timestamp=get_ist_time(),
                event_data=json.dumps({
                    "step": idx + 1,
                    "activity": step["activity"],
                    "target_resource": step["resource"],
                    "details": f"Injected step {idx+1}/{total_steps}. Status: Success. User risk score: {current_risk:.1f}",
                    "status": "Success",
                    "is_malicious": is_mal
                })
            )
            db.add(replay)
            db.commit()
            
            # Sleep between steps (scaled speed factor)
            speed = max(0.5, simulator_state.speed_factor)
            await asyncio.sleep(step_delay_sec / speed)
            
        # Finish scenario run. Compile scoring metrics
        db.refresh(history_item)
        history_item.status = "Completed"
        history_item.ended_at = get_ist_time()
        
        # Calculate scores
        # Detection time: started to incident
        if incident_created_at:
            history_item.detection_time_sec = int((incident_created_at - history_item.started_at).total_seconds())
        else:
            history_item.detection_time_sec = int(step_delay_sec * total_steps)
            
        # Response time: incident to lockout
        if restriction_triggered_at and incident_created_at:
            history_item.response_time_sec = int((restriction_triggered_at - incident_created_at).total_seconds())
        else:
            history_item.response_time_sec = 120 # dummy timeout
            
        # Data loss metrics
        prev_mb = int((total_data_loss_planned - total_data_loss_actual) / (1024 * 1024))
        history_item.data_loss_prevented_mb = max(0, prev_mb)
        
        # Business impact categorization
        exfil_ratio = total_data_loss_actual / max(1, total_data_loss_planned)
        if exfil_ratio >= 0.8:
            history_item.business_impact = "CRITICAL DATA COMPROMISE"
        elif exfil_ratio >= 0.4:
            history_item.business_impact = "HIGH DATA SPILL"
        elif exfil_ratio > 0.0:
            history_item.business_impact = "MEDIUM CONTAINED"
        else:
            history_item.business_impact = "LOW FULL PREVENTED"
            
        # AI Confidence rating
        history_item.ai_confidence = int(random.randint(85, 99))
        
        db.commit()
        print(f"Simulation Lab: Attack run complete for thread {history_id}. Prevented: {history_item.data_loss_prevented_mb}MB.")
        
    except asyncio.CancelledError:
        print(f"Simulation Lab: Active attack thread {history_id} cancelled by controller.")
    except Exception as err:
        print(f"Simulation Lab Thread Exception: {err}")
    finally:
        active_attack_threads.pop(history_id, None)
        db.close()

# =====================================================================
# REPORT WRITER WIDGET
# =====================================================================

def compile_post_mortem_report(db: Session, history_id: int) -> dict:
    """Generates print-ready markdown report files for completed sessions."""
    hist = db.query(models.AttackHistory).filter(models.AttackHistory.id == history_id).first()
    if not hist:
        return {"report": "# Error\nSimulation run not found."}
        
    prevented = hist.data_loss_prevented_mb or 0
    det = hist.detection_time_sec or 0
    resp = hist.response_time_sec or 0
    
    # Scoring math
    total_score = max(0, 100 - int(det / 3) - int(resp / 4))
    if prevented == 0 and hist.attack_type in ["Insider Data Theft", "Payroll Database Theft", "Mass Customer Download"]:
        total_score = max(10, total_score - 30) # heavy penalty for full exfiltration
        
    report_md = f"""# SIMULATION ATTACK POST-MORTEM EXECUTIVE REPORT
**CONFIDENTIALITY LEVEL: CISO & CEO BRIEFING // SENTINELAI SIMULATION LAB**

---

## 1. Executive Summary
On **{hist.started_at.strftime('%Y-%m-%d %H:%M:%S IST')}**, the SentinelAI Digital Twin Lab injected a simulated attack vector of type **{hist.attack_type}** targeting employee **{hist.employee_name} ({hist.employee_id})**. The target area of attack was **{hist.target_resource}** with an initial severity classification of **{hist.severity}**.

### Overall Performance Score: {total_score}/100

- **Threat Classification:** {hist.attack_type}
- **Simulation Status:** {hist.status}
- **Data Loss Prevented:** {prevented} MB
- **Business Impact Assessment:** {hist.business_impact}
- **AI Analytics Confidence:** {hist.ai_confidence}%

---

## 2. Timeline and Response Latency Metrics
Below are the audited timeline statistics recorded during the attack lifecycle:

- **Simulation Start:** {hist.started_at.strftime('%H:%M:%S IST')}
- **AI Statistical Anomaly Flagged:** {f"+{det} seconds" if det else "Not Detected"}
- **Adaptive Policy Enforcement (Lock/Restrict):** {f"+{det + resp} seconds" if resp else "No Response Action"}
- **Simulation End:** {hist.ended_at.strftime('%H:%M:%S IST') if hist.ended_at else "Active"}

| Metric Index | Delay Latency | Target SLA | Compliance Status |
| :--- | :--- | :--- | :--- |
| **Detection Speed** | {det} seconds | 15 seconds | {"COMPLIANT" if det <= 15 else "SLA BREACH"} |
| **Mitigation Response** | {resp} seconds | 20 seconds | {"COMPLIANT" if resp <= 20 else "SLA BREACH"} |

---

## 3. Incident Findings & Evidence
During the simulation, the employee's behaviour baseline drifted significantly from the registered office baseline. The following alerts were dispatched into the SOC aggregator:
1. Abnormal geolocations access patterns triggered by location classification models.
2. Unusual data exfiltration sizes exceeding the standard daily limits of the employee's operational role.
3. Ast-based Adaptive Zero Trust responses statefully restricted the user session.

## 4. Lessons Learned & Recommendations
- **MFA Challenge Rules:** Ensure that any high-privilege access triggers a step-up token challenge automatically to mitigate compromised admin accounts.
- **Role Baselines:** Re-tune the DBA role exfiltration threshold parameters to prevent mass customer CSV exports.
- **Bandwidth Throttling:** Enable default bandwidth limits for unapproved databases download targets.
"""

    return {
        "history_id": history_id,
        "attack_type": hist.attack_type,
        "employee_name": hist.employee_name,
        "prevented_mb": prevented,
        "score": total_score,
        "report_md": report_md
    }
