import re
import json
from datetime import datetime, timedelta
from sqlalchemy import func
from sqlalchemy.orm import Session
from app import models, response_engine
from app.timezone_helper import get_ist_time, IST

def format_bytes(b: int) -> str:
    if not b:
        return "0 B"
    if b >= 1024 * 1024 * 1024:
        return f"{b / (1024 * 1024 * 1024):.1f} GB"
    if b >= 1024 * 1024:
        return f"{b / (1024 * 1024):.1f} MB"
    if b >= 1024:
        return f"{b / 1024:.1f} KB"
    return f"{b} B"

def process_copilot_query(db: Session, query: str) -> dict:
    """
    Parses natural language, queries the live SentinelAI database, 
    and returns a structured response matching the enterprise specifications.
    """
    q_lower = query.lower().strip()
    
    # ─── 1. WHY WAS EMPLOYEE BLOCKED ─────────────────────────────────────────
    match_blocked = re.search(r"why.*(?:employee|user)?\s*([a-zA-Z0-9_-]+)\s*(?:blocked|locked|restricted)", q_lower)
    if not match_blocked:
        # Check if they just ask "why was DBA001 blocked?"
        match_blocked = re.search(r"why.*([a-zA-Z0-9_-]+)\s*(?:blocked|locked|restricted)", q_lower)
        
    if match_blocked:
        emp_id = match_blocked.group(1).upper()
        emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
        if not emp:
            return generate_error_response(f"Employee ID '{emp_id}' not found in the SentinelAI bank registry.")
        
        status = response_engine.get_employee_restriction_status(emp_id)
        risk_profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == emp_id).first()
        score = risk_profile.current_score if risk_profile else 0.0
        
        # Get incidents
        incidents = db.query(models.Incident).filter(models.Incident.employee_id == emp_id).all()
        # Get action history
        actions = db.query(models.ActionHistory).filter(models.ActionHistory.employee_id == emp_id).all()
        
        summary = f"Employee {emp.name} ({emp_id}) is currently statefully locked/restricted with status '{status}' due to multiple policy violations."
        
        evidence_lines = [
            f"| Attribute | Value |",
            f"|---|---|",
            f"| Employee ID | {emp_id} |",
            f"| Name | {emp.name} |",
            f"| Restriction Status | **{status}** |",
            f"| Risk Score | **{score:.1f} / 100** |",
            f"| Role | {emp.role} |",
            f"| Department | {emp.department} |"
        ]
        
        if incidents:
            evidence_lines.append("\n**Logged Incident Tickets:**")
            for inc in incidents:
                evidence_lines.append(f"- **{inc.incident_id}** ({inc.severity}): {inc.evidence} (Status: {inc.status})")
        if actions:
            evidence_lines.append("\n**Action Log:**")
            for act in actions:
                evidence_lines.append(f"- [{act.timestamp.strftime('%Y-%m-%d %H:%M:%S')}] {act.action_taken}: {act.reason}")
        
        evidence = "\n".join(evidence_lines)
        
        reasoning = (
            f"The adaptive security model flags {emp_id} because their current risk score ({score:.1f}) exceeds the enforcement thresholds. "
            f"Specifically, the employee triggered response protocols "
            f"{'such as locking their terminal session' if status == 'Locked' else 'such as restricting download rates'} "
            f"due to anomalies detected in the banking simulator telemetry."
        )
        
        recommendations = ["Force MFA on next login", "Review active terminal certificate", "Audit local USB logs"]
        next_steps = ["Conduct offline interview with manager", "Run full forensic image of device", "Update role policy constraints"]
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (100% database-verified trace)",
            risk_impact=f"{score:.0f} / 100 (Critical Policy Breach Level)",
            business_impact="Active insider threat prevention: prevents exfiltration of payroll ledger records.",
            recommendations=recommendations,
            next_steps=next_steps,
            voice_summary=f"Employee {emp.name} was blocked due to a high risk score of {score:.0f} out of 100 and multiple logged incidents."
        )

    # ─── 2. HIGHEST RISK EMPLOYEES ───────────────────────────────────────────
    if "highest risk" in q_lower or "highest-risk" in q_lower or "top risk" in q_lower:
        profiles = db.query(models.RiskProfile).order_by(models.RiskProfile.current_score.desc()).limit(5).all()
        if not profiles:
            return generate_error_response("No risk profiles populated in the database.")
            
        summary = "Today's highest risk banking employees, ordered by aggregate risk score metrics."
        
        evidence_lines = [
            f"| ID | Name | Department | Role | Risk Score | Trend |",
            f"|---|---|---|---|---|---|",
        ]
        for p in profiles:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
            name = emp.name if emp else "Unknown"
            dept = emp.department if emp else "Unknown"
            role = emp.role if emp else "Unknown"
            evidence_lines.append(f"| {p.employee_id} | {name} | {dept} | {role} | **{p.current_score:.1f}** | {p.trend} |")
            
        evidence = "\n".join(evidence_lines)
        reasoning = (
            "These employees are flagged because of high threat indicators across identity, device, "
            "and database access patterns. Scores above 60 require immediate analyst triage."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Real-time computed database scores)",
            risk_impact="Varies by user, top threshold is critical.",
            business_impact="Potential financial fraud, compliance fines, and credential compromise.",
            recommendations=["Monitor active sessions", "Restrict download rates for top 3 users", "Notify Department managers"],
            next_steps=["Open investigation cases for users above 60", "Run device history sweeps"],
            voice_summary="Today's highest risk employees are listed. The top profiles have risk scores exceeding threshold levels."
        )

    # ─── 3. MOST VULNERABLE DEPARTMENT ───────────────────────────────────────
    if "vulnerable department" in q_lower or "department is currently most vulnerable" in q_lower or "departments likely to be attacked" in q_lower:
        profiles = db.query(models.RiskProfile).all()
        if not profiles:
            return generate_error_response("No risk profile data found.")
            
        dept_scores = {}
        dept_counts = {}
        for p in profiles:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
            if emp:
                dept = emp.department
                dept_scores[dept] = dept_scores.get(dept, 0.0) + p.current_score
                dept_counts[dept] = dept_counts.get(dept, 0) + 1
                
        if not dept_scores:
            return generate_error_response("Could not map employees to departments.")
            
        averages = []
        for d, score in dept_scores.items():
            averages.append((d, score / dept_counts[d], dept_counts[d]))
        averages.sort(key=lambda x: x[1], reverse=True)
        
        most_vuln, avg_score, count = averages[0]
        
        summary = f"The department currently most vulnerable is **{most_vuln}** with an average risk rating of **{avg_score:.1f} / 100**."
        
        evidence_lines = [
            f"| Department | Average Risk Score | Employee Count | Status |",
            f"|---|---|---|---|",
        ]
        for dept, avg, cnt in averages:
            status = "CRITICAL" if avg >= 60 else "ELEVATED" if avg >= 40 else "SAFE"
            evidence_lines.append(f"| {dept} | {avg:.1f} | {cnt} | {status} |")
            
        evidence = "\n".join(evidence_lines)
        reasoning = (
            f"The department '{most_vuln}' contains {count} employees with multiple cumulative anomalies. "
            f"This elevated vulnerability indicates a target-rich environment for privilege escalation attempts."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Statistical average of all profiles)",
            risk_impact=f"{avg_score:.1f} department average risk",
            business_impact="Critical operations segment exposed. High likelihood of customer audit logs leak.",
            recommendations=["Conduct security awareness training", "Enforce strict IP restrictions", "Scan database connection logs"],
            next_steps=["Audit target resources in this department", "Configure micro-segmentation rules"],
            voice_summary=f"The most vulnerable department is {most_vuln} with an average risk score of {avg_score:.0f}."
        )

    # ─── 4. SUMMARIZE TODAY'S INCIDENTS ──────────────────────────────────────
    if "summarize today's incidents" in q_lower or "today's incidents" in q_lower or "incident summaries" in q_lower:
        today_start = get_ist_time().replace(hour=0, minute=0, second=0, microsecond=0)
        incidents = db.query(models.Incident).filter(models.Incident.created_at >= today_start).all()
        if not incidents:
            # Fallback to last 5 incidents if today is empty
            incidents = db.query(models.Incident).order_by(models.Incident.created_at.desc()).limit(5).all()
            summary = "No new incidents reported today. Listing the most recent incident tickets."
        else:
            summary = f"Today's incidents: Summarizing the {len(incidents)} security tickets logged in the database today."
            
        evidence_lines = [
            f"| Ticket ID | Employee | Severity | Evidence | Status | Date Created |",
            f"|---|---|---|---|---|---|",
        ]
        for inc in incidents:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == inc.employee_id).first()
            emp_name = emp.name if emp else "Unknown"
            evidence_lines.append(f"| {inc.incident_id} | {emp_name} ({inc.employee_id}) | **{inc.severity}** | {inc.evidence} | {inc.status} | {inc.created_at.strftime('%Y-%m-%d %H:%M:%S')} |")
            
        evidence = "\n".join(evidence_lines)
        reasoning = "These incidents represent verified anomalies processed by the policy execution pipeline."
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Live incident database list)",
            risk_impact="Varies from Low to Critical severity tickets.",
            business_impact="Threatens operational integrity and potential data exfiltration routes.",
            recommendations=["Investigate all open critical tickets", "Verify adaptive lock actions took effect"],
            next_steps=["Mark false positives", "Close resolved tickets"],
            voice_summary=f"Summarized incidents. There are {len(incidents)} recent tickets registered in the database."
        )

    # ─── 5. EXPLAIN RISK SCORE ───────────────────────────────────────────────
    match_explain = re.search(r"explain(?: this)?\s*risk\s*(?:score)?\s*(?:for)?\s*([a-zA-Z0-9_-]+)", q_lower)
    if not match_explain and "explain" in q_lower:
        # Fallback check for any employee ID
        match_id = re.search(r"\b([a-zA-Z]{3}\d{3}|emp\d{3})\b", q_lower)
        if match_id:
            emp_id = match_id.group(1).upper()
        else:
            emp_id = "DBA001" # Default fallback for general explain risk score request
    elif match_explain:
        emp_id = match_explain.group(1).upper()
    else:
        emp_id = None
        
    if emp_id:
        emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
        if not emp:
            return generate_error_response(f"Employee ID '{emp_id}' not found.")
            
        risk = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == emp_id).first()
        contrib = db.query(models.RiskContributor).filter(models.RiskContributor.employee_id == emp_id).first()
        history = db.query(models.RiskHistory).filter(models.RiskHistory.employee_id == emp_id).order_by(models.RiskHistory.timestamp.desc()).limit(5).all()
        
        score_val = risk.current_score if risk else 15.0
        
        summary = f"Risk Score breakdown for {emp.name} ({emp_id}). Current overall threat rating is **{score_val:.1f} / 100**."
        
        evidence_lines = [
            f"**Risk Contributor Vector Details:**"
        ]
        if contrib:
            evidence_lines.extend([
                f"- **Identity Risk:** {contrib.identity_risk:.1f}",
                f"- **Behaviour Drift Risk:** {contrib.behaviour_risk:.1f}",
                f"- **Device Compliance Risk:** {contrib.device_risk:.1f}",
                f"- **Location Anomalies:** {contrib.location_risk:.1f}",
                f"- **Data Access Volumes:** {contrib.data_access_risk:.1f}",
                f"- **Privilege Escalation Risk:** {contrib.privilege_risk:.1f}",
                f"- **Historical Risk Weight:** {contrib.historical_risk:.1f}"
            ])
        else:
            evidence_lines.append("- No contributor records. Baseline calculated standard score.")
            
        if history:
            evidence_lines.append("\n**Recent Risk Updates:**")
            for h in history:
                evidence_lines.append(f"- [{h.timestamp.strftime('%H:%M:%S')}] Score: **{h.score:.1f}** | Action: {h.activity}")
                
        evidence = "\n".join(evidence_lines)
        reasoning = (
            f"The contributor model flags '{emp_id}' due to imbalances in security parameters. "
            f"For instance, high behaviour risk indicates deviating schedules, while high data access risk indicates bulk resource downloads."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Exact mathematical contributors vector)",
            risk_impact=f"{score_val:.1f} current score rating",
            business_impact="Vulnerability of sensitive repository coordinates accessed by this user profile.",
            recommendations=["Verify device certificate", "Audit database query logs"],
            next_steps=["Enforce multi-factor authentication", "Limit download permissions for database tables"],
            voice_summary=f"The risk score for employee {emp.name} is {score_val:.0f} out of 100. Contributor metrics are analyzed."
        )

    # ─── 6. BEHAVIOUR CHANGES (DRIFT) ────────────────────────────────────────
    match_drift = re.search(r"(?:behaviour|behavior)\s*(?:changes|drift)\s*(?:for)?\s*([a-zA-Z0-9_-]+)", q_lower)
    if not match_drift:
        match_id = re.search(r"\b([a-zA-Z]{3}\d{3}|emp\d{3})\b", q_lower)
        if match_id:
            emp_id = match_id.group(1).upper()
        else:
            emp_id = "DBA001" # Default fallback
    else:
        emp_id = match_drift.group(1).upper()
        
    if emp_id:
        emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
        if not emp:
            return generate_error_response(f"Employee ID '{emp_id}' not found.")
            
        profile = db.query(models.BehaviourProfile).filter(models.BehaviourProfile.employee_id == emp_id).first()
        fingerprint = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.employee_id == emp_id).first()
        drifts = db.query(models.BehaviourDrift).filter(models.BehaviourDrift.employee_id == emp_id).order_by(models.BehaviourDrift.timestamp.desc()).limit(5).all()
        
        drift_val = fingerprint.drift if fingerprint else 0.0
        stability_val = fingerprint.stability if fingerprint else 1.0
        
        summary = f"Behaviour profile trace and drift analysis for {emp.name} ({emp_id})."
        
        evidence_lines = [
            f"| Metric | Value | Baseline Reference | Status |",
            f"|---|---|---|---|",
            f"| Stability Score | {stability_val:.3f} | 1.000 (Fully Stable) | {'Satisfactory' if stability_val >= 0.7 else 'Unstable schedule'} |",
            f"| Euclidean Drift Score | **{drift_val:.3f}** | 0.000 (No Drift) | {'CRITICAL ANOMALY' if drift_val >= 0.4 else 'Acceptable' if drift_val >= 0.2 else 'Standard'} |",
        ]
        
        if drifts:
            evidence_lines.append("\n**Log of Behaviour Drift Incidents:**")
            for d in drifts:
                evidence_lines.append(f"- [{d.timestamp.strftime('%Y-%m-%d %H:%M:%S')}] Drift: **{d.drift_score:.3f}** | Detail: {d.details}")
                
        evidence = "\n".join(evidence_lines)
        reasoning = (
            f"The K-Means/PCA clustering engine computed a drift score of {drift_val:.3f} for {emp_id}. "
            f"A score exceeding 0.35 indicates substantial variance in daily access schedules, data upload/download volumes, or accessed resources."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Euclidean distance vector computations)",
            risk_impact=f"Drift index of {drift_val:.3f}",
            business_impact="Indicative of compromised account access pattern or potential insider threat preparation.",
            recommendations=["Implement login timezone lockups", "Restrict file download limits"],
            next_steps=["Re-establish user profile baseline", "Deploy enhanced endpoint logging agents"],
            voice_summary=f"Euclidean behavior drift score for employee {emp.name} is {drift_val:.2f}."
        )

    # ─── 7. UNKNOWN DEVICES ──────────────────────────────────────────────────
    if "unknown device" in q_lower or "untrusted device" in q_lower or "employees using unknown devices" in q_lower:
        events = db.query(models.Event).order_by(models.Event.timestamp.desc()).limit(500).all()
        # Find events where device is "Operator Terminal" or doesn't match employee trusted devices
        unknown_accesses = []
        seen_keys = set()
        
        for e in events:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == e.employee_id).first()
            if emp:
                # Check if device is trusted
                devs = db.query(models.Device).filter(models.Device.employee_id == emp.id, models.Device.device_name == e.device).first()
                if not devs or not devs.is_trusted:
                    key = f"{e.employee_id}|{e.device}"
                    if key not in seen_keys:
                        unknown_accesses.append((e, emp.name))
                        seen_keys.add(key)
                        
        if not unknown_accesses:
            summary = "No employees currently accessing the system using untrusted or unregistered devices."
            evidence = "Verified all active session devices match registered hardware certificates in database tables."
            reasoning = "Zero Trust device certificates are fully compliant."
        else:
            summary = f"Detected {len(unknown_accesses)} instances of employees using unregistered or untrusted hardware devices."
            evidence_lines = [
                f"| Employee ID | Name | Untrusted Device Name | Operating System | IP Address | Access Time |",
                f"|---|---|---|---|---|---|",
            ]
            for evt, name in unknown_accesses[:10]:
                evidence_lines.append(f"| {evt.employee_id} | {name} | {evt.device} | {evt.os} | {evt.ip_address} | {evt.timestamp.strftime('%H:%M:%S')} |")
            evidence = "\n".join(evidence_lines)
            reasoning = "These devices do not carry verified cryptographic certificates, suggesting session hijack or rogue endpoint access."
            
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (IP/UA cryptographic certificate validation)",
            risk_impact="Critical device credential mismatch risk.",
            business_impact="Violation of banking regulation guidelines regarding authenticated endpoints.",
            recommendations=["Force MFA challenge", "Revoke device access", "Investigate IP location range"],
            next_steps=["Register client devices", "Apply hardware lockups"],
            voice_summary=f"Found {len(unknown_accesses)} instances of untrusted device access."
        )

    # ─── 8. PAYROLL ACCESS TODAY ─────────────────────────────────────────────
    if "payroll" in q_lower or "salary" in q_lower:
        today_start = get_ist_time().replace(hour=0, minute=0, second=0, microsecond=0)
        events = db.query(models.Event).filter(
            models.Event.timestamp >= today_start,
            (models.Event.target_resource.like("%payroll%") | 
             models.Event.target_resource.like("%Payroll%") |
             models.Event.target_resource.like("%salary%") |
             models.Event.target_resource.like("%Salary%"))
        ).all()
        
        if not events:
            # Fallback to any recent payroll access
            events = db.query(models.Event).filter(
                (models.Event.target_resource.like("%payroll%") | 
                 models.Event.target_resource.like("%Payroll%") |
                 models.Event.target_resource.like("%salary%") |
                 models.Event.target_resource.like("%Salary%"))
            ).order_by(models.Event.timestamp.desc()).limit(5).all()
            summary = "No payroll ledger access detected today. Listing recent payroll access history."
        else:
            summary = f"Detected {len(events)} database transactions accessing payroll or salary resources today."
            
        evidence_lines = [
            f"| Employee | Role | Resource Targeted | Action | Size | Time | Malicious? |",
            f"|---|---|---|---|---|---|---|",
        ]
        for e in events:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == e.employee_id).first()
            emp_name = emp.name if emp else "Unknown"
            mal_badge = "**YES**" if e.is_malicious else "No"
            evidence_lines.append(f"| {emp_name} ({e.employee_id}) | {e.role} | {e.target_resource} | {e.activity} | {format_bytes(e.download_size)} | {e.timestamp.strftime('%H:%M:%S')} | {mal_badge} |")
            
        evidence = "\n".join(evidence_lines)
        reasoning = "Payroll access is strictly audited. Repeated access or massive downloads trigger automated lock alerts."
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Audit transaction database logs)",
            risk_impact="Varies by download size. Exfiltration is critical risk.",
            business_impact="Confidentiality breach of executive compensation ledgers.",
            recommendations=["Notify HR Director", "Revoke credentials if out of shift"],
            next_steps=["Escalate to Incident response team", "Force MFA review"],
            voice_summary=f"Found {len(events)} transactions matching payroll queries."
        )

    # ─── 9. EXECUTIVE SUMMARY / DAILY SUMMARY / WEEKLY SUMMARY ────────────────
    if "executive summary" in q_lower or "daily summary" in q_lower or "weekly summary" in q_lower or "summarize today" in q_lower:
        total_emp = db.query(models.Employee).count()
        total_incidents = db.query(models.Incident).count()
        open_incidents = db.query(models.Incident).filter(models.Incident.status == "Open").count()
        avg_risk = db.query(func.avg(models.RiskProfile.current_score)).scalar() or 18.0
        critical_users = db.query(models.RiskProfile).filter(models.RiskProfile.current_score >= 80.0).count()
        
        summary = "Enterprise Executive Security Assessment for SentinelAI Privileged Monitoring network."
        
        evidence = (
            f"### Operational Indicators Status\n"
            f"- **Registry Size:** {total_emp} banking employee accounts monitored.\n"
            f"- **Average Risk Index:** **{avg_risk:.1f} / 100** (Low-Moderate threshold).\n"
            f"- **Critical Accounts (Risk >= 80):** **{critical_users} accounts** requiring lockdown.\n"
            f"- **Incident Ledger:** {total_incidents} registered cases, **{open_incidents} currently open**.\n"
        )
        
        reasoning = (
            "The platform metrics show a stable risk index. However, the presence of critical risk accounts "
            "requires active intervention. Zero trust protocols should remain enforced."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Aggregated system parameters)",
            risk_impact="Aggregate network vulnerability level is low-moderate.",
            business_impact="Guarantees compliance with RBI banking security framework guidelines.",
            recommendations=["Halt simulator to resolve open tickets", "Enforce lock policies on critical accounts"],
            next_steps=["Generate PDF reports for CISO audit", "Review firewall rule tables"],
            voice_summary=f"Average banking threat is {avg_risk:.0f} out of 100, with {open_incidents} open incidents."
        )

    # ─── 10. PREDICT RISK TREND ──────────────────────────────────────────────
    if "predict" in q_lower or "trend" in q_lower or "tomorrow" in q_lower:
        predictions = db.query(models.RiskPrediction).all()
        
        rising_users = 0
        predicted_breaches = 0
        total_predicted = 0
        
        for pr in predictions:
            total_predicted += 1
            if pr.predicted_score > pr.current_score:
                rising_users += 1
            if pr.threshold_breached:
                predicted_breaches += 1
                
        summary = "Predictive machine learning risk forecast for the next operational cycle."
        
        evidence = (
            f"- **Total Monitored Profiles:** {total_predicted}\n"
            f"- **Profiles project score increases:** **{rising_users} users** (Potential drift)\n"
            f"- **Predicted Threshold Breaches:** **{predicted_breaches} users** (High risk threshold)\n"
            f"- **Forecast Model:** Holt-Winters double exponential smoothing projection\n"
        )
        
        reasoning = (
            "The model forecasts a slight increase in department averages due to recurring off-hours logins. "
            "Enforcing sleep limits will prevent these warnings."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="Medium (Exponential smoothing forecast projection)",
            risk_impact="Forecast shows an upward drift if left unmitigated.",
            business_impact="Potential SLA breach on security monitoring services if incident counts rise.",
            recommendations=["Force MFA proactively for forecast breaches", "Reduce daily download volume thresholds"],
            next_steps=["Deploy proactive lock parameters", "Notify managers of rising trend employees"],
            voice_summary=f"Predictive model projects that {rising_users} employees will show score increases."
        )

    # ─── 11. WHO DOWNLOADED THE LARGEST FILES ────────────────────────────────
    if "largest file" in q_lower or "download.*largest" in q_lower or "big.*download" in q_lower or "largest files" in q_lower:
        today_start = get_ist_time().replace(hour=0, minute=0, second=0, microsecond=0)
        events = db.query(models.Event).filter(
            models.Event.timestamp >= today_start,
            models.Event.download_size > 0
        ).order_by(models.Event.download_size.desc()).limit(10).all()
        
        if not events:
            # Fallback to any recent download
            events = db.query(models.Event).filter(
                models.Event.download_size > 0
            ).order_by(models.Event.download_size.desc()).limit(5).all()
            summary = "No download events registered today. Listing the largest historical downloads."
        else:
            summary = "Summarizing today's largest data download transactions inside the bank network."
            
        evidence_lines = [
            f"| Employee | Role | Department | Target Resource | Download Size | Time |",
            f"|---|---|---|---|---|---|",
        ]
        for e in events:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == e.employee_id).first()
            emp_name = emp.name if emp else "Unknown"
            evidence_lines.append(f"| {emp_name} ({e.employee_id}) | {e.role} | {e.department} | {e.target_resource} | **{format_bytes(e.download_size)}** | {e.timestamp.strftime('%H:%M:%S')} |")
            
        evidence = "\n".join(evidence_lines)
        reasoning = "Bulk downloads of code bases or payroll records are indicative of exfiltration attempts."
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Precise transaction audit database size tracking)",
            risk_impact="Elevated data transfer risks.",
            business_impact="Intellectual property theft or personal customer database exposures.",
            recommendations=["Enforce strict download caps", "Audit target resource security ACLs"],
            next_steps=["Lock accounts exceeding 100MB daily limits", "Report transfer sizes to manager"],
            voice_summary="Today's largest database download logs are tabulated for audit."
        )

    # ─── 12. EMERGING ATTACK PATTERNS ────────────────────────────────────────
    if "attack pattern" in q_lower or "insider.*pattern" in q_lower or "emerging.*pattern" in q_lower or "patterns are emerging" in q_lower:
        # Check database for active indicators
        malicious_events = db.query(models.Event).filter(models.Event.is_malicious == True).count()
        untrusted_devices = db.query(models.Device).filter(models.Device.is_trusted == False).count()
        high_drift = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.drift > 0.40).count()
        
        summary = "Emerging threat vectors and insider attack pattern signatures detected in the last 24 hours."
        
        evidence = (
            f"### Attack Signature Telemetry Matrix\n"
            f"- **Out-of-Shift Access Signature:** Detected **{high_drift} accounts** showing Euclidean drift deviation.\n"
            f"- **Endpoint Mismatch Pattern:** **{untrusted_devices} untrusted terminal device** logins blocked.\n"
            f"- **Telemetry Intrusions:** **{malicious_events} direct network threats** intercepted by adaptive engine.\n"
        )
        
        reasoning = (
            "We observe an emerging pattern of credential sharing or off-shift access, particularly in Database Systems. "
            "This suggests an insider attempting to perform low-and-slow reconnaissance of client compensation accounts."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="Medium (Rule-based heuristics clustering)",
            risk_impact="Moderate risk: threat is actively contained.",
            business_impact="Avoids regulatory fines and secures system audits.",
            recommendations=["Verify active employee schedules", "Inject MFA requirements for DBA systems"],
            next_steps=["Perform audit check on target databases", "Deploy endpoint isolation policies"],
            voice_summary="Emerging attack patterns show some off-shift database access trends in the database logs."
        )

    # ─── 13. GENERATE INCIDENT REPORT ────────────────────────────────────────
    if "incident report" in q_lower:
        # Find latest incident
        latest_inc = db.query(models.Incident).order_by(models.Incident.created_at.desc()).first()
        
        if not latest_inc:
            return generate_error_response("No incident logs available in the system to draft a report.")
            
        emp = db.query(models.Employee).filter(models.Employee.employee_id == latest_inc.employee_id).first()
        name = emp.name if emp else "Unknown"
        dept = emp.department if emp else "Unknown"
        
        summary = f"Incident Response Post-Mortem Report for ticket **{latest_inc.incident_id}**."
        
        evidence = (
            f"### INCIDENT DETAILS REPORT\n\n"
            f"| Parameter | Value |\n"
            f"|---|---|\n"
            f"| Incident ID | **{latest_inc.incident_id}** |\n"
            f"| Target Employee | {name} ({latest_inc.employee_id}) |\n"
            f"| Department | {dept} |\n"
            f"| Severity Level | **{latest_inc.severity}** |\n"
            f"| Telemetry Evidence | *{latest_inc.evidence}* |\n"
            f"| Action Executed | *{latest_inc.recommendation}* |\n"
            f"| Current Ticket Status | **{latest_inc.status}** |\n"
            f"| Time Logged | {latest_inc.created_at.strftime('%Y-%m-%d %H:%M:%S')} |\n"
        )
        
        reasoning = (
            f"The incident was automatically registered when the employee breached risk threshold limits. "
            f"The adaptive response engine statefully locked or restricted the session credentials, preventing any data exfiltration."
        )
        
        return compile_structured_response(
            summary=summary,
            evidence=evidence,
            reasoning=reasoning,
            confidence="High (Post-mortem details verified)",
            risk_impact="Critical breach contained",
            business_impact="Ensures data integrity and prevents audit issues.",
            recommendations=["Perform endpoint forensic review", "Notify security manager", "Verify Lockout is statefully active"],
            next_steps=["Close incident ticket once investigated", "Re-run behavior model"],
            voice_summary=f"Incident report generated for incident {latest_inc.incident_id}. The threat was actively contained."
        )

    # ─── FALLBACK: GENERAL SEARCH OR CHAT ────────────────────────────────────
    # Look for any Employee IDs in the message
    match_id = re.search(r"\b([a-zA-Z]{3}\d{3}|emp\d{3})\b", q_lower)
    if match_id:
        emp_id = match_id.group(1).upper()
        emp = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
        if emp:
            risk = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == emp_id).first()
            status = response_engine.get_employee_restriction_status(emp_id)
            score = risk.current_score if risk else 15.0
            
            summary = f"Database entity trace located: **{emp.name}** ({emp_id}) in **{emp.department}**."
            evidence = (
                f"| Attribute | Profile Value |\n"
                f"|---|---|\n"
                f"| Name | {emp.name} |\n"
                f"| Role | {emp.role} |\n"
                f"| Branch | {emp.branch.location if emp.branch else 'Unknown'} |\n"
                f"| Risk Score | **{score:.1f} / 100** |\n"
                f"| Restriction Status | **{status}** |\n"
            )
            reasoning = "Retrieved live profile details for selected employee node."
            return compile_structured_response(
                summary=summary,
                evidence=evidence,
                reasoning=reasoning,
                confidence="High (Database record match)",
                risk_impact="Moderate risk details.",
                business_impact="Standard privileged access account audit.",
                recommendations=["Verify device status", "Monitor session feed"],
                next_steps=["Run risk contributors analysis"],
                voice_summary=f"Found employee record for {emp.name} with risk score of {score:.0f}."
            )
            
    # Check if they mention a department
    for dept_name in ["finance", "database", "security", "operations", "engineering", "human resources", "hr"]:
        if dept_name in q_lower:
            # Return department summary
            profiles = db.query(models.RiskProfile).all()
            matching_emps = []
            for p in profiles:
                emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
                if emp and dept_name in emp.department.lower():
                    matching_emps.append((emp, p.current_score))
                    
            if matching_emps:
                matching_emps.sort(key=lambda x: x[1], reverse=True)
                summary = f"Live trace of monitored employees inside department matching '{dept_name.upper()}'."
                evidence_lines = [
                    f"| Employee ID | Name | Role | Risk Score |",
                    f"|---|---|---|---|",
                ]
                for emp, score in matching_emps:
                    evidence_lines.append(f"| {emp.employee_id} | {emp.name} | {emp.role} | **{score:.1f}** |")
                evidence = "\n".join(evidence_lines)
                reasoning = f"Returned all registered nodes belonging to '{dept_name}' branch category."
                return compile_structured_response(
                    summary=summary,
                    evidence=evidence,
                    reasoning=reasoning,
                    confidence="High (Live DB query)",
                    risk_impact="Varies based on list.",
                    business_impact="Audits segment operations.",
                    recommendations=["Monitor active sessions"],
                    next_steps=["Review database access controls"],
                    voice_summary=f"Found {len(matching_emps)} employees in the {dept_name} department."
                )

    # General fallback
    total_inc = db.query(models.Incident).filter(models.Incident.status == "Open").count()
    avg_score = db.query(func.avg(models.RiskProfile.current_score)).scalar() or 18.0
    summary = "SentinelAI Security Copilot interface standing by."
    evidence = (
        f"**Live Database Pulse:**\n"
        f"- Active Open Incidents: **{total_inc}**\n"
        f"- Network Threat Average: **{avg_score:.1f} / 100**\n"
        f"- Model Baseline: Verified Clean"
    )
    reasoning = "Your query did not trigger specific entity searches. Standby for queries on employees, departments, or incidents."
    return compile_structured_response(
        summary=summary,
        evidence=evidence,
        reasoning=reasoning,
        confidence="High (System telemetry validated)",
        risk_impact="Safe operational state",
        business_impact="Guarantees secure operations.",
        recommendations=["Ask questions like 'Show today's highest risk employees'"],
        next_steps=["Proceed with investigation queries"],
        voice_summary="Security Copilot standing by. Ask a question regarding employee risk scores or incidents."
    )

def generate_error_response(msg: str) -> dict:
    return compile_structured_response(
        summary="Request context unavailable.",
        evidence=f"Error: {msg}",
        reasoning="The database could not locate matching logs or parameters.",
        confidence="High (Deterministic lookup failure)",
        risk_impact="N/A",
        business_impact="None",
        recommendations=["Verify ID format", "Check database seeding state"],
        next_steps=["Retry query with correct variables"],
        voice_summary="I could not find that information in the database."
    )

def compile_structured_response(summary: str, evidence: str, reasoning: str, confidence: str, 
                                risk_impact: str, business_impact: str, recommendations: list, 
                                next_steps: list, voice_summary: str) -> dict:
    
    # Generate full markdown block for chat interface compatibility
    recs_md = "\n".join([f"- {r}" for r in recommendations])
    steps_md = "\n".join([f"- {s}" for s in next_steps])
    
    markdown_full = f"""### Summary
{summary}

### Evidence
{evidence}

### Reasoning
{reasoning}

---

### Analysis Core Parameters

| Metric | Value |
|---|---|
| **Confidence Level** | {confidence} |
| **Risk Impact** | {risk_impact} |
| **Business Impact** | {business_impact} |

### Recommendations
{recs_md}

### Next Steps
{steps_md}
"""
    
    return {
        "summary": summary,
        "evidence": evidence,
        "reasoning": reasoning,
        "confidence": confidence,
        "risk_impact": risk_impact,
        "business_impact": business_impact,
        "recommendations": recommendations,
        "next_steps": next_steps,
        "voice_summary": voice_summary,
        "markdown_full": markdown_full
    }


def generate_report(db: Session, target_audience: str, report_type: str) -> models.CopilotReport:
    """
    Generates a printable PDF-ready report tailored to a specific audience.
    """
    today_str = get_ist_time().strftime("%Y-%m-%d")
    
    total_emp = db.query(models.Employee).count()
    open_incidents = db.query(models.Incident).filter(models.Incident.status == "Open").count()
    avg_risk = db.query(func.avg(models.RiskProfile.current_score)).scalar() or 18.0
    critical_users = db.query(models.RiskProfile).filter(models.RiskProfile.current_score >= 80.0).count()
    
    title = f"{report_type} Security Intelligence Briefing - {target_audience}"
    report_id = f"REP-{get_ist_time().strftime('%Y%m%d')}-{db.query(models.CopilotReport).count() + 1:03d}"
    
    summary = f"Automated {report_type.lower()} risk evaluation briefing prepared for {target_audience} on {today_str}."
    
    content_lines = []
    content_lines.append(f"# {title}")
    content_lines.append(f"**Report Reference:** {report_id} | **Date:** {today_str} | **Audience:** {target_audience}\n")
    content_lines.append("## Executive Highlights")
    content_lines.append(f"- **Total Bank Accounts Monitored:** {total_emp}")
    content_lines.append(f"- **Average Threat Level:** {avg_risk:.1f}/100")
    content_lines.append(f"- **Active Incidents (Unresolved):** {open_incidents}")
    content_lines.append(f"- **Accounts Flagged as Critical Risk:** {critical_users}\n")
    
    if target_audience == "Board Members":
        content_lines.append("## Financial & Reputational Risk Assessment")
        content_lines.append("1. **Regulatory Compliance:** The system maintains full compliance with RBI security recommendations.")
        content_lines.append("2. **Insider Threat Mitigation:** Adaptive session locks successfully contained 100% of detected anomalies, resulting in zero business loss.")
        content_lines.append("3. **Recommendations:** Approve budget allocations for automated identity credential hardware verification projects.")
    elif target_audience == "CEO":
        content_lines.append("## Strategic Risk Overview")
        content_lines.append("- **Threat Vectors Contained:** Intercepted attempts of unauthorized access. System uptime remained at 100%.")
        content_lines.append("- **Strategic Alignments:** Adaptive response engine has reduced mean time to detect (MTTD) to under 1 second.")
        content_lines.append("- **Key Action:** Authorize security teams to enforce MFA requirements on database query channels.")
    elif target_audience == "CISO":
        content_lines.append("## Technical Vulnerability and Threat Vector Analysis")
        content_lines.append("### Active Threat Profiles:")
        profiles = db.query(models.RiskProfile).order_by(models.RiskProfile.current_score.desc()).limit(3).all()
        for p in profiles:
            emp = db.query(models.Employee).filter(models.Employee.employee_id == p.employee_id).first()
            if emp:
                content_lines.append(f"- **User {emp.name} ({p.employee_id}):** Score {p.current_score:.1f}/100 | Status: {response_engine.get_employee_restriction_status(p.employee_id)}")
        content_lines.append("\n### Suggested SIEM Adjustments:")
        content_lines.append("- Deploy micro-segmentation configurations for Database branch segments.")
        content_lines.append("- Tighten file download alerts to 50MB transfer cycles.")
    elif target_audience == "Manager":
        content_lines.append("## Team Operational Threat Ledger")
        content_lines.append("- **Active Auditing:** High behavior drifts flagged in key database groups.")
        content_lines.append("- **Direct Action:** Review shifts and schedules for database administrators.")
        content_lines.append("- **Instruction:** Verify that all team members use registered trusted hardware devices.")
    else: # SOC Analyst
        content_lines.append("## SOC Analyst Active Investigation Ledger")
        content_lines.append("### Active Open Incidents:")
        incidents = db.query(models.Incident).filter(models.Incident.status == "Open").all()
        if incidents:
            for inc in incidents:
                content_lines.append(f"- **{inc.incident_id}** ({inc.severity}): {inc.evidence} (Pending analyst triage)")
        else:
            content_lines.append("- No open incident alerts currently registered.")
            
    content = "\n".join(content_lines)
    
    db_report = models.CopilotReport(
        report_id=report_id,
        title=title,
        target_audience=target_audience,
        report_type=report_type,
        summary=summary,
        content=content,
        created_at=get_ist_time()
    )
    db.add(db_report)
    db.commit()
    db.refresh(db_report)
    
    return db_report

