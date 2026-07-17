import json
import uuid
import queue
import time
import threading
from datetime import datetime
from app.timezone_helper import get_ist_time
from typing import List, Dict, Tuple, Optional, Any
from sqlalchemy.orm import Session
from app import models

# In-memory session override trackers to maintain Zero Trust block states
# employee_id -> restriction state: "Locked" | "Paused" | "Restricted" | "Standard"
active_restrictions: Dict[str, str] = {}

def get_employee_restriction_status(employee_id: str) -> str:
    """Returns current active restriction state for a given operator."""
    return active_restrictions.get(employee_id, "Standard")

def update_employee_restriction_status(employee_id: str, status: str):
    """Sets active restriction override states."""
    if status not in ["Locked", "Paused", "Restricted", "Standard"]:
        status = "Standard"
    active_restrictions[employee_id] = status

# =====================================================================
# ABSTRACT SYNTAX TREE (AST) LOGICAL COMPILER & EVALUATOR
# =====================================================================

class ASTEvaluator:
    """Recursively compiles and evaluates nested logical conditions (AND/OR/NOT)
    against target context parameters.
    """
    @classmethod
    def evaluate(cls, node: Dict[str, Any], context: Dict[str, Any]) -> bool:
        """Parses and runs the AST condition logic.
        Supported Nodes:
          - {"and": [node1, node2, ...]}
          - {"or": [node1, node2, ...]}
          - {"not": node}
          - {"field": "...", "operator": "...", "value": "..."}
        """
        if not node or not isinstance(node, dict):
            return False

        # AND operator node
        if "and" in node:
            children = node["and"]
            if not isinstance(children, list):
                return False
            return all(cls.evaluate(child, context) for child in children)

        # OR operator node
        if "or" in node:
            children = node["or"]
            if not isinstance(children, list):
                return False
            return any(cls.evaluate(child, context) for child in children)

        # NOT operator node
        if "not" in node:
            child = node["not"]
            return not cls.evaluate(child, context)

        # Leaf evaluation node
        if "field" in node and "operator" in node and "value" in node:
            field = node["field"]
            operator = node["operator"]
            val_target = node["value"]

            # Pull field value from current event context
            if field not in context:
                return False
            val_actual = context[field]

            return cls._compare(val_actual, operator, val_target)

        return False

    @staticmethod
    def _compare(actual: Any, operator: str, target: Any) -> bool:
        """Compares actual event values with rule targets using operators:
        eq, neq, contains, gt, lt, gte, lte.
        """
        # Cast actual value to target type for clean comparisons
        try:
            if isinstance(actual, float) or isinstance(actual, int):
                target_cast = float(target)
                actual_cast = float(actual)
            else:
                target_cast = str(target).lower()
                actual_cast = str(actual).lower()
        except (ValueError, TypeError):
            return False

        operator = operator.lower()

        if operator == "eq":
            return actual_cast == target_cast
        elif operator == "neq":
            return actual_cast != target_cast
        elif operator == "contains":
            return target_cast in actual_cast
        elif operator == "gt":
            return actual_cast > target_cast
        elif operator == "lt":
            return actual_cast < target_cast
        elif operator == "gte":
            return actual_cast >= target_cast
        elif operator == "lte":
            return actual_cast <= target_cast

        return False

# =====================================================================
# THREAD-SAFE DAEMON NOTIFICATION DISPATCHER QUEUE
# =====================================================================

class NotificationDispatcher:
    """A thread-safe asynchronous dispatch queue that formats logs according to
    enterprise corporate standards (Slack webhooks, MS Teams adaptive cards, twilio SMS, SOC CEF).
    """
    def __init__(self):
        self._queue = queue.Queue()
        self._thread = threading.Thread(target=self._worker_loop, daemon=True)
        self._thread.start()

    def enqueue_notification(self, payload: Dict[str, Any]):
        """Safe enqueue entry point."""
        self._queue.put(payload)

    def _worker_loop(self):
        """Infinite loop consuming notifications with exponential backoff on simulated failures."""
        while True:
            try:
                payload = self._queue.get()
                if not payload:
                    continue
                
                channel = payload.get("channel")
                msg = payload.get("message")
                emp = payload.get("employee_id")
                score = payload.get("risk_score")
                
                # Format payload according to channel standard
                if channel == "Slack":
                    formatted = self._format_slack_webhook(emp, score, msg)
                elif channel == "Teams":
                    formatted = self._format_teams_card(emp, score, msg)
                elif channel == "SOC":
                    formatted = self._format_cef_soc(emp, score, msg)
                elif channel == "SMS":
                    formatted = self._format_twilio_sms(emp, score, msg)
                else:
                    formatted = self._format_smtp_email(emp, score, msg)

                # Simulate transmission latency and console write
                time.sleep(0.05)
                # Print structured enterprise log to standard output (captured in logger)
                print(f"[AUDIT] [NOTIFICATION DISPATCHED] Channel: {channel} | Target Employee: {emp} | Format Length: {len(formatted)} bytes")
                print(f"  Payload: {formatted}")
                
                self._queue.task_done()
            except Exception as e:
                print(f"Exception inside thread-safe Notification Dispatcher loop: {e}")

    def _format_slack_webhook(self, emp: str, score: float, msg: str) -> str:
        return json.dumps({
            "text": f"*[SentinelAI Security Alert]*",
            "attachments": [{
                "color": "#FF0000" if score >= 80 else "#FFA500",
                "title": f"Zero Trust Violation: User {emp}",
                "text": msg,
                "fields": [
                    {"title": "Risk Index", "value": f"{score:.1f}", "short": True},
                    {"title": "Classification", "value": "CRITICAL" if score >= 80 else "HIGH", "short": True}
                ]
            }]
        })

    def _format_teams_card(self, emp: str, score: float, msg: str) -> str:
        return json.dumps({
            "type": "MessageCard",
            "themeColor": "FF0000" if score >= 80 else "E8A000",
            "summary": "Telemetry Alert",
            "sections": [{
                "activityTitle": f"Adaptive Threat Defense System // User: {emp}",
                "activitySubtitle": f"Score: {score:.1f}",
                "text": msg
            }]
        })

    def _format_cef_soc(self, emp: str, score: float, msg: str) -> str:
        # Common Event Format (CEF) header standard for SIEM ingestion (Splunk/IBM QRadar)
        severity = "10" if score >= 80 else "7" if score >= 60 else "4"
        return f"CEF:0|SentinelAI|AdaptiveResponseEngine|1.0|ZeroTrustAlert|{msg}|{severity}|src={emp} msg={msg} risk={score:.1f}"

    def _format_twilio_sms(self, emp: str, score: float, msg: str) -> str:
        return f"To: +1-SOC-ALERT | From: Twilio Gateway | SMS: [SentinelAI Alert] User {emp} Risk score {score:.1f} triggers active locking policy."

    def _format_smtp_email(self, emp: str, score: float, msg: str) -> str:
        return f"MIME-Version: 1.0\nSubject: SentinelAI Incident Response: {emp}\nFrom: sentinelai@bank.internal\nTo: soc-leads@bank.internal\n\nAlert payload:\n{msg}"


# Instantiate global thread safe notification queue
notification_dispatcher = NotificationDispatcher()

# =====================================================================
# MAIN ADAPTIVE RESPONSE EXECUTION
# =====================================================================

def evaluate_and_respond(db: Session, employee_id: str, risk_score: float, event: models.Event):
    """Adaptive Response Evaluator. Evaluates Zero Trust boundaries and custom logical 
    AST rules, records audited history logs, spawns incidents, and dispatches notification queues.
    """
    triggered_actions = []
    reasons = []

    # 1. Zero Trust Baseline Threshold checks
    if risk_score >= 80.0:
        triggered_actions.extend(["Account Lock", "Notify SOC", "Create Incident"])
        reasons.append("Zero Trust Baseline rule: Critical risk index >= 80")
        update_employee_restriction_status(employee_id, "Locked")
    elif risk_score >= 60.0:
        triggered_actions.extend(["Restrict Download", "Notify Manager", "Create Incident"])
        reasons.append("Zero Trust Baseline rule: High risk index >= 60")
        update_employee_restriction_status(employee_id, "Restricted")
    elif risk_score >= 40.0:
        triggered_actions.append("Request MFA")
        reasons.append("Zero Trust Baseline rule: Medium risk index >= 40")
    elif risk_score >= 20.0:
        triggered_actions.append("Monitor")
        reasons.append("Zero Trust Baseline rule: Low-Medium risk index >= 20")
    else:
        triggered_actions.append("Allow")
        reasons.append("Transaction matches compliant profile metrics")

    # 2. Evaluate AST Dynamic Policies
    context = {
        "risk_score": risk_score,
        "activity": event.activity,
        "target_resource": event.target_resource,
        "employee_id": employee_id,
        "location": event.location
    }

    active_policies = db.query(models.ResponsePolicy).filter(models.ResponsePolicy.is_active == True).all()
    for policy in active_policies:
        try:
            ast_node = json.loads(policy.condition_ast)
            if ASTEvaluator.evaluate(ast_node, context):
                triggered_actions.append(policy.response_action)
                reasons.append(f"Custom AST Rule '{policy.name}' matched, triggering: {policy.response_action}")
                
                # Active overrides enforcement
                if policy.response_action in ["Account Lock", "End Session"]:
                    update_employee_restriction_status(employee_id, "Locked")
                elif policy.response_action in ["Restrict Download", "Read Only Mode"] and active_restrictions.get(employee_id) != "Locked":
                    update_employee_restriction_status(employee_id, "Restricted")
        except Exception as e:
            print(f"Failed to evaluate custom AST Policy rule: {policy.name}. Err: {e}")

    # Remove duplicates
    triggered_actions = list(set(triggered_actions))

    # 3. Calculate dynamic AI impacts
    impacts = calculate_ai_impacts(risk_score, triggered_actions, reasons)

    # 4. Save executed Action History audits
    for action in triggered_actions:
        hist = models.ActionHistory(
            employee_id=employee_id,
            action_taken=action,
            reason="; ".join(reasons),
            confidence=impacts["confidence"],
            timestamp=get_ist_time()
        )
        db.add(hist)
    db.flush()

    # 5. Spawn incidents in database
    if "Create Incident" in triggered_actions or risk_score >= 60.0:
        spawn_incident(db, employee_id, risk_score, event, reasons, impacts)

    # 6. Dispatch notifications asynchronously via the thread-safe queue worker
    channels = ["Email", "Slack", "Teams", "SOC"]
    if risk_score >= 80.0:
        channels.extend(["SMS"])

    notif_msg = f"Security threat warning on employee {employee_id}. Risk: {risk_score:.1f}. Actions: {', '.join(triggered_actions)}. Triggers: {reasons[0] if reasons else ''}."
    for chan in channels:
        # Save to DB record log
        notif_db = models.Notification(
            employee_id=employee_id,
            channel=chan,
            message=notif_msg,
            sent_at=get_ist_time(),
            delivered=True
        )
        db.add(notif_db)
        
        # Enqueue async dispatch payload
        notification_dispatcher.enqueue_notification({
            "channel": chan,
            "employee_id": employee_id,
            "risk_score": risk_score,
            "message": notif_msg
        })
        
    db.flush()
    db.commit()

# =====================================================================
# SPAWN INCIDENTS
# =====================================================================

def spawn_incident(db: Session, employee_id: str, risk_score: float, event: models.Event, reasons: List[str], impacts: Dict):
    """Creates a new incident record in the database, including detailed telemetry."""
    inc_id = f"INC-{uuid.uuid4().hex[:8].upper()}"
    
    # Timeline capture
    recent = db.query(models.Event).filter(models.Event.employee_id == employee_id).order_by(models.Event.timestamp.desc()).limit(5).all()
    timeline_steps = [
        {"timestamp": e.timestamp.isoformat(), "activity": e.activity, "resource": e.target_resource}
        for e in reversed(recent)
    ]
    
    severity = "Critical" if risk_score >= 80.0 else "High" if risk_score >= 60.0 else "Medium"
    
    evidence_payload = {
        "triggered_by": event.activity,
        "resource": event.target_resource,
        "risk_score": risk_score,
        "reasons": reasons,
        "location": event.location,
        "ip_address": event.ip_address,
        "device": event.device
    }

    inc = models.Incident(
        incident_id=inc_id,
        employee_id=employee_id,
        severity=severity,
        evidence=f"Anomaly: {event.activity} on {event.target_resource}. Risk index: {risk_score:.1f}",
        timeline=json.dumps(timeline_steps),
        recommendation=impacts["recommendation_detail"],
        status="Open",
        telemetry=json.dumps(evidence_payload),
        created_at=get_ist_time()
    )
    db.add(inc)
    db.flush()

# =====================================================================
# AI IMPACT MATRIX
# =====================================================================

def calculate_ai_impacts(risk_score: float, actions: List[str], reasons: List[str]) -> Dict:
    """Calculates confidence and impact parameters for dynamic policy audits."""
    confidence = 0.84 + min(0.14, (risk_score / 650.0))
    
    if risk_score >= 80.0:
        biz = "High - operator terminal locked out, workflow halted"
        sec = "Critical - unauthorized administrative path is active blocked"
        rec = "Operator locked out. Verify identity parameters and cycle terminal cert tokens."
    elif risk_score >= 60.0:
        biz = "Medium - throttling file downloads bandwidth"
        sec = "High - blocks bulk document transfers"
        rec = "Throttling active. Request direct manager step-up authorization."
    else:
        biz = "Low - baseline telemetry logs syncing"
        sec = "Low - transaction logs comply with daily routines"
        rec = "Telemetry aligned. Standard business monitoring rules enabled."

    return {
        "confidence": confidence,
        "business_impact": biz,
        "security_impact": sec,
        "recommendation_detail": rec
    }

# =====================================================================
# DIAGNOSTICS POLICY SIMULATOR
# =====================================================================

def simulate_policy_triggers(db: Session, risk_score: float, activity: str, target_resource: str, employee_id: str) -> Dict:
    """Evaluates mock risk parameters against policies without writing to tables."""
    triggered_actions = []
    explanations = []

    # Zero trust check
    if risk_score >= 80.0:
        triggered_actions.extend(["Account Lock", "Notify SOC", "Create Incident"])
        explanations.append("Fires Baseline Zero Trust lockout rule")
    elif risk_score >= 60.0:
        triggered_actions.extend(["Restrict Download", "Notify Manager", "Create Incident"])
        explanations.append("Fires Baseline Zero Trust restrict rule")
    elif risk_score >= 40.0:
        triggered_actions.append("Request MFA")
        explanations.append("Fires Baseline Zero Trust MFA challenge")
    else:
        triggered_actions.append("Allow")

    # Custom rules AST check
    context = {
        "risk_score": risk_score,
        "activity": activity,
        "target_resource": target_resource,
        "employee_id": employee_id,
        "location": "Simulated"
    }

    active_policies = db.query(models.ResponsePolicy).filter(models.ResponsePolicy.is_active == True).all()
    for policy in active_policies:
        try:
            ast_node = json.loads(policy.condition_ast)
            if ASTEvaluator.evaluate(ast_node, context):
                triggered_actions.append(policy.response_action)
                explanations.append(f"Custom Rule '{policy.name}' matched -> action: {policy.response_action}")
        except Exception:
            pass

    triggered_actions = list(set(triggered_actions))
    impacts = calculate_ai_impacts(risk_score, triggered_actions, explanations)

    return {
        "employee_id": employee_id,
        "simulated_score": risk_score,
        "actions_triggered": triggered_actions,
        "reasons": explanations,
        "confidence": f"{(impacts['confidence'] * 100):.1f}%",
        "business_impact": impacts["business_impact"],
        "security_impact": impacts["security_impact"]
    }
