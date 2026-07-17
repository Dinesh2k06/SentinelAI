import json
import math
from datetime import datetime, timedelta
from app.timezone_helper import get_ist_time
from typing import List, Dict, Tuple, Optional
from sqlalchemy.orm import Session
from app import models

# =====================================================================
# HYBRID AI DETECTION MODULES
# =====================================================================

class StatisticalAnomalyDetector:
    """Computes continuous statistical deviation (Z-scores, angular distance)
    for user behaviors relative to historical averages.
    """
    @staticmethod
    def calculate_circular_time_deviation(current_minutes: float, baseline_mean_minutes: float, baseline_std: float = 120.0) -> float:
        """Calculates distance between wrap-around times (minutes from midnight).
        Maps times onto a 2D unit circle to compute angular distance.
        """
        if baseline_std <= 0:
            baseline_std = 120.0
            
        theta_curr = 2.0 * math.pi * current_minutes / 1440.0
        theta_base = 2.0 * math.pi * baseline_mean_minutes / 1440.0
        
        # Angular distance: d = pi - |pi - |theta_1 - theta_2||
        diff = abs(theta_curr - theta_base)
        angular_dist = math.pi - abs(math.pi - diff)
        
        # Map back to minutes representation
        minutes_dist = (angular_dist / (2.0 * math.pi)) * 1440.0
        
        # Z-score of angular minutes distance
        z_score = minutes_dist / baseline_std
        return z_score

    @staticmethod
    def calculate_z_score(value: float, mean: float, std: float, min_std: float = 1.0) -> float:
        """Computes statistical Z-score deviation, applying min_std to prevent division by zero."""
        effective_std = max(std, min_std)
        return max(0.0, (value - mean) / effective_std)


class ContextSequenceMarkovChain:
    """Evaluates session context transition probabilities. Renders anomalous negative 
    log-likelihood (NLL) scores for sequence anomalies.
    """
    # Matrix of action transitions probability defaults
    # Columns/Rows: [Login, DB Query, Sensitive Data, Admin/Privilege, Session Exit]
    TRANSITION_MATRIX = {
        "Login": {"View Dashboard": 0.50, "Open Database": 0.20, "Query Table": 0.15, "Privilege Escalation": 0.01, "Logout": 0.14},
        "View Dashboard": {"Open Database": 0.40, "Query Table": 0.30, "Logout": 0.20, "Disable Logs": 0.01, "Firewall Change": 0.09},
        "Open Database": {"Query Table": 0.60, "Export CSV": 0.15, "Download Report": 0.15, "Mass Download": 0.02, "Logout": 0.08},
        "Query Table": {"Open Database": 0.20, "Export CSV": 0.30, "Download Report": 0.30, "Mass Download": 0.05, "USB Data Copy": 0.05, "Logout": 0.10},
        "Export CSV": {"Query Table": 0.50, "Download Report": 0.20, "USB Data Copy": 0.10, "Mass Download": 0.05, "Logout": 0.15},
        "Download Report": {"Query Table": 0.50, "Export CSV": 0.20, "USB Data Copy": 0.10, "Mass Download": 0.05, "Logout": 0.15},
        "Mass Download": {"Query Table": 0.20, "USB Data Copy": 0.40, "Export CSV": 0.10, "Logout": 0.30},
        "USB Data Copy": {"Query Table": 0.20, "Logout": 0.60, "Login": 0.20},
        "Privilege Escalation": {"Query Table": 0.30, "Firewall Change": 0.30, "Disable Logs": 0.30, "Logout": 0.10},
        "Firewall Change": {"View Dashboard": 0.40, "Logout": 0.40, "Disable Logs": 0.20},
        "Disable Logs": {"Query Table": 0.30, "Logout": 0.50, "Firewall Change": 0.20},
        "Logout": {"Login": 0.90, "Logout": 0.10}
    }

    @classmethod
    def evaluate_transition_anomaly(cls, last_activity: Optional[str], current_activity: str) -> float:
        """Returns NLL deviation (0 to 100) for a state transition.
        NLL = -ln(probability + epsilon)
        """
        if not last_activity or last_activity not in cls.TRANSITION_MATRIX:
            return 10.0  # Safe default base
            
        prob_dict = cls.TRANSITION_MATRIX[last_activity]
        # Match standard activities keywords if exact key doesn't exist
        matched_prob = 0.02  # Default base probability for rare actions
        
        for key, prob in prob_dict.items():
            if key.lower() in current_activity.lower() or current_activity.lower() in key.lower():
                matched_prob = prob
                break
                
        # NLL calculation
        nll = -math.log(matched_prob + 1e-4)
        
        # Max NLL for epsilon is ~9.2 (maps to 100 risk), Min NLL for 0.9 is ~0.1 (maps to 0 risk)
        scaled_risk = (nll / 9.2) * 100.0
        return min(100.0, max(0.0, scaled_risk))


class SHAPExplainer:
    """Attributes exact fractional contributions (in points) from individual
    risk categories (Identity, Behaviour, Device, Location, Data, Privilege, History) 
    to compile explainable security checklists.
    """
    @staticmethod
    def compute_shap_values(
        base_scores: Dict[str, float], multipliers: float, final_score: float
    ) -> Dict[str, float]:
        """Calculates Shapley additive contribution margins for each category.
        Ensures sum(shap_values) matches the final_score exactly.
        """
        total_base = sum(base_scores.values())
        if total_base <= 0:
            return {k: 0.0 for k in base_scores.keys()}
            
        # Distribute scaled multiplier margins proportionally
        shap_values = {}
        for cat, val in base_scores.items():
            proportion = val / total_base
            shap_values[cat] = val + (proportion * (final_score - total_base))
            
        return shap_values


class HoltWintersForecaster:
    """Applies double exponential smoothing (level and trend) to historical
    score ticks to forecast future values and estimate threshold breaches.
    """
    @staticmethod
    def forecast_next_score(history_scores: List[float], alpha: float = 0.5, beta: float = 0.4) -> Tuple[float, float]:
        """Returns (predicted_score, trend_slope)."""
        if len(history_scores) < 2:
            return (history_scores[0] if history_scores else 10.0, 0.0)
            
        # Initial level
        level = history_scores[0]
        trend = history_scores[1] - history_scores[0]
        
        for y in history_scores[1:]:
            last_level = level
            level = alpha * y + (1 - alpha) * (level + trend)
            trend = beta * (level - last_level) + (1 - beta) * trend
            
        # Forecast next 4 events
        forecasted = level + 4.0 * trend
        return (min(100.0, max(0.0, forecasted)), trend)


class RiskAdaptiveAccessControl:
    """Evaluates the severity and context (Teller vs Admin) to issue dynamic risk response options,
    preventing operational deadlocks while restricting high-risk activity.
    """
    @staticmethod
    def get_dynamic_policy(score: float, role: str) -> List[Tuple[str, str]]:
        """Returns List of (Recommendation, Severity) based on RAdAC logic."""
        role_lower = role.lower()
        is_privileged_role = "admin" in role_lower or "security" in role_lower or "architect" in role_lower
        
        # Adaptive severity classification
        if score >= 80.0:
            if is_privileged_role:
                # Privileged accounts get stepped-up credentials prompts rather than immediate lockouts
                # to prevent complete operational shutdown during false alarms
                return [
                    ("Initiate Strict Out-of-Band Manager Approval", "Critical"),
                    ("Trigger Mandatory YubiKey MFA Prompt", "Critical"),
                    ("Restrict high-volume DB data transfers", "High")
                ]
            else:
                return [
                    ("Block Device Credential Session", "Critical"),
                    ("Disable Active User Directory Registry", "Critical"),
                    ("Notify Incident Operations Lead", "High")
                ]
        elif score >= 60.0:
            return [
                ("Notify Department Manager", "High"),
                ("Limit batch data download bandwidth", "Medium"),
                ("Disable USB data transfer write parameters", "Medium")
            ]
        elif score >= 40.0:
            return [
                ("Trigger Step-up Token MFA Validation", "Medium"),
                ("Monitor real-time session commands list", "Medium")
            ]
        elif score >= 20.0:
            return [
                ("Verify device TLS certificate authority", "Low")
            ]
        else:
            return [
                ("Standard security policy enforced", "Low")
            ]

# =====================================================================
# MAIN RISK COMPILATION ENGINE
# =====================================================================

session_transition_tracker: Dict[str, str] = {}

def evaluate_risk(db: Session, event: models.Event):
    """Refactored hybrid risk evaluation logic combining Z-scores, Markov transition NLL,
    SHAP contributions, Holt-Winters double-smoothed trend lines, and RAdAC policies.
    """
    emp_id = event.employee_id
    session_id = event.session_id

    # 1. Read dependencies
    profile = db.query(models.BehaviourProfile).filter(models.BehaviourProfile.employee_id == emp_id).first()
    fingerprint = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.employee_id == emp_id).first()
    devices = db.query(models.Device).filter(models.Device.employee_id == emp_id).all()
    employee = db.query(models.Employee).filter(models.Employee.employee_id == emp_id).first()
    role = employee.role if employee else "Operator"

    # Fetch previous histories to evaluate velocity and Markov sequence transitions
    recent_history = db.query(models.RiskHistory).filter(models.RiskHistory.employee_id == emp_id).order_by(models.RiskHistory.timestamp.desc()).limit(15).all()

    # 2. Statistical Anomaly: Schedule Angular Deviation
    current_minutes = event.timestamp.hour * 60 + event.timestamp.minute
    schedule_z = 0.0
    if profile:
        profile_data = json.loads(profile.profile_data)
        avg_login = profile_data.get("avg_login_time", 540.0)
        # Login standard deviation or fallback to 2.5 hours (150 minutes)
        schedule_z = StatisticalAnomalyDetector.calculate_circular_time_deviation(current_minutes, avg_login, 150.0)

    # 3. Statistical Anomaly: Data Volume Deviation
    data_vol_z = 0.0
    if profile:
        profile_data = json.loads(profile.profile_data)
        avg_dl = profile_data.get("avg_download_size", 5000000.0)
        dl_std = profile_data.get("download_size_std_deviation", 1000000.0)
        
        current_vol = event.download_size + event.upload_size
        if current_vol > 0:
            data_vol_z = StatisticalAnomalyDetector.calculate_z_score(current_vol, avg_dl, dl_std, min_std=2000000.0)

    # 4. Context Sequence Anomaly: Markov Transition Probability
    last_activity = session_transition_tracker.get(session_id)
    session_transition_tracker[session_id] = event.activity
    markov_risk = ContextSequenceMarkovChain.evaluate_transition_anomaly(last_activity, event.activity)

    # 5. Compile baseline category contributor metrics (0.0 to 100.0 scale)
    identity_risk = 10.0
    if schedule_z > 2.0:
        identity_risk += min(45.0, (schedule_z - 2.0) * 15.0)
    # Failed logins check
    if profile:
        profile_data = json.loads(profile.profile_data)
        failed = profile_data.get("failed_logins", 0)
        if failed > 0:
            identity_risk += min(40.0, failed * 15.0)
    identity_risk = min(100.0, identity_risk)

    behaviour_risk = 10.0
    if fingerprint:
        behaviour_risk += min(90.0, fingerprint.drift * 90.0)
    behaviour_risk = min(100.0, behaviour_risk)

    device_risk = 10.0
    known_devices = [d.device_name for d in devices]
    if event.device not in known_devices and "Operator Terminal" not in event.device:
        device_risk += 75.0
    if "Kali" in event.os:
        device_risk = 95.0
    device_risk = min(100.0, device_risk)

    location_risk = 10.0
    if event.location == "North Korea":
        location_risk = 100.0
    elif profile:
        profile_data = json.loads(profile.profile_data)
        locs = profile_data.get("locations", {})
        if event.location not in locs:
            location_risk += 65.0
    location_risk = min(100.0, location_risk)

    data_access_risk = 10.0
    if data_vol_z > 2.0:
        data_access_risk += min(55.0, (data_vol_z - 2.0) * 15.0)
    if event.activity == "USB Data Copy":
        data_access_risk += 45.0
    elif event.activity == "Mass Download":
        data_access_risk += 50.0
    data_access_risk = min(100.0, data_access_risk)

    privilege_risk = 10.0
    if event.activity == "Privilege Escalation":
        privilege_risk = 95.0
    elif event.activity == "Disable Logs":
        privilege_risk = 90.0
    elif "Payroll" in event.target_resource or "Access Payroll" in event.activity:
        privilege_risk = 60.0
    privilege_risk = min(100.0, privilege_risk)

    historical_risk = 10.0
    hi_risk_logs = sum(1 for h in recent_history if h.score >= 70.0)
    historical_risk += min(90.0, hi_risk_logs * 15.0)

    # 6. Combined baseline
    base_scores = {
        "identity_risk": identity_risk,
        "behaviour_risk": behaviour_risk,
        "device_risk": device_risk,
        "location_risk": location_risk,
        "data_access_risk": data_access_risk,
        "privilege_risk": privilege_risk,
        "historical_risk": historical_risk
    }

    weighted_base = (
        0.10 * identity_risk +
        0.15 * behaviour_risk +
        0.15 * device_risk +
        0.10 * location_risk +
        0.20 * data_access_risk +
        0.20 * privilege_risk +
        0.10 * historical_risk
    )

    # Contextual multipliers
    multiplier = 1.0
    # Markov sequence multiplier if transition likelihood NLL is extremely high
    if markov_risk > 65.0:
        multiplier *= 1.25
        
    if event.location == "North Korea" or "Kali" in event.os:
        multiplier *= 1.4

    final_score = min(100.0, weighted_base * multiplier)

    # 7. SHAP Attribution Calculations
    shap_values = SHAPExplainer.compute_shap_values(base_scores, multiplier, final_score)

    # 8. Explainable Reasons List (XAI)
    reasons = compile_hybrid_xai_reasons(
        event, profile, shap_values, schedule_z, data_vol_z, markov_risk
    )

    # 9. Database updates
    # A. Add Risk History log
    history = models.RiskHistory(
        employee_id=emp_id,
        timestamp=get_ist_time(),
        score=final_score,
        activity=event.activity,
        reasons=json.dumps(reasons)
    )
    db.add(history)
    db.flush()

    # B. Update Risk Profile
    risk_profile = db.query(models.RiskProfile).filter(models.RiskProfile.employee_id == emp_id).first()
    if not risk_profile:
        risk_profile = models.RiskProfile(
            employee_id=emp_id,
            current_score=final_score,
            trend="Stable",
            last_calculated=get_ist_time()
        )
        db.add(risk_profile)
    else:
        # Determine trend based on previous scores
        risk_profile.trend = calculate_trend(db, emp_id, final_score)
        risk_profile.current_score = final_score
        risk_profile.last_calculated = get_ist_time()

    # C. Update Risk Contributors
    contrib = db.query(models.RiskContributor).filter(models.RiskContributor.employee_id == emp_id).first()
    if not contrib:
        contrib = models.RiskContributor(
            employee_id=emp_id,
            identity_risk=shap_values["identity_risk"],
            behaviour_risk=shap_values["behaviour_risk"],
            device_risk=shap_values["device_risk"],
            location_risk=shap_values["location_risk"],
            data_access_risk=shap_values["data_access_risk"],
            privilege_risk=shap_values["privilege_risk"],
            historical_risk=shap_values["historical_risk"],
            last_updated=get_ist_time()
        )
        db.add(contrib)
    else:
        contrib.identity_risk = shap_values["identity_risk"]
        contrib.behaviour_risk = shap_values["behaviour_risk"]
        contrib.device_risk = shap_values["device_risk"]
        contrib.location_risk = shap_values["location_risk"]
        contrib.data_access_risk = shap_values["data_access_risk"]
        contrib.privilege_risk = shap_values["privilege_risk"]
        contrib.historical_risk = shap_values["historical_risk"]
        contrib.last_updated = get_ist_time()

    # D. Save RAdAC Recommendations
    db.query(models.RiskRecommendation).filter(models.RiskRecommendation.employee_id == emp_id).delete()
    radac_policies = RiskAdaptiveAccessControl.get_dynamic_policy(final_score, role)
    for rec_text, severity in radac_policies:
        db_rec = models.RiskRecommendation(
            employee_id=emp_id,
            recommendation=rec_text,
            severity=severity,
            created_at=get_ist_time()
        )
        db.add(db_rec)

    # E. Calculate Holt-Winters Predictions
    hist_scores = [float(h.score) for h in reversed(recent_history)] + [final_score]
    predicted_score, trend_slope = HoltWintersForecaster.forecast_next_score(hist_scores)
    
    minutes_until = 0
    breached = final_score >= 80.0
    
    if trend_slope > 0 and final_score < 80.0:
        # Assume an event happens every 1.5 minutes on average
        events_to_breach = (80.0 - final_score) / trend_slope
        minutes_until = max(1, int(events_to_breach * 1.5))

    pred = db.query(models.RiskPrediction).filter(models.RiskPrediction.employee_id == emp_id).first()
    if not pred:
        pred = models.RiskPrediction(
            employee_id=emp_id,
            current_score=final_score,
            predicted_score=predicted_score,
            minutes_until_threshold=minutes_until,
            threshold_breached=breached,
            last_updated=get_ist_time()
        )
        db.add(pred)
    else:
        pred.current_score = final_score
        pred.predicted_score = predicted_score
        pred.minutes_until_threshold = minutes_until
        pred.threshold_breached = breached
        pred.last_updated = get_ist_time()

    db.commit()

# =====================================================================
# UTILITIES AND LOGGING EXPLAINERS
# =====================================================================

def compile_hybrid_xai_reasons(
    event: models.Event, profile: Optional[models.BehaviourProfile],
    shap_values: Dict[str, float], schedule_z: float, data_vol_z: float,
    markov_risk: float
) -> List[str]:
    reasons = []
    
    # 1. Triggered rules with precise SHAP value offsets
    if shap_values["identity_risk"] > 25.0:
        reasons.append(f"Shift Deviation (Z-score: {schedule_z:.2f}) [Identity Risk impact: +{shap_values['identity_risk']:.1f} pts]")
    if shap_values["device_risk"] > 40.0:
        reasons.append(f"Untrusted workstation fingerprint signature: {event.device} [Device Risk impact: +{shap_values['device_risk']:.1f} pts]")
    if "Kali" in event.os:
        reasons.append(f"Malicious Operating System indicator: Kali Linux [Device Risk impact: +{shap_values['device_risk']:.1f} pts]")
    if shap_values["location_risk"] > 35.0:
        reasons.append(f"Unfamiliar login geolocation coordinate: {event.location} [Location Risk impact: +{shap_values['location_risk']:.1f} pts]")
    if shap_values["data_access_risk"] > 25.0:
        reasons.append(f"Anomalous session file downloads transfer volume (Z-score: {data_vol_z:.2f}) [Data Risk impact: +{shap_values['data_access_risk']:.1f} pts]")
    if shap_values["privilege_risk"] > 35.0:
        reasons.append(f"High privilege command validation: {event.activity} [Privilege Risk impact: +{shap_values['privilege_risk']:.1f} pts]")
    if shap_values["behaviour_risk"] > 30.0:
        reasons.append(f"AI Behaviour profile fingerprint deviation [Behaviour Risk impact: +{shap_values['behaviour_risk']:.1f} pts]")
    if markov_risk > 65.0:
        reasons.append(f"Suspicious session transition flow anomaly (NLL risk: {markov_risk:.1f}) [Sequence Multiplier Triggered]")
        
    if not reasons:
        reasons.append("Standard business execution matching operator baseline history")
        
    return reasons

def calculate_trend(db: Session, employee_id: str, current_score: float) -> str:
    prev = db.query(models.RiskHistory.score).filter(
        models.RiskHistory.employee_id == employee_id
    ).order_by(models.RiskHistory.timestamp.desc()).limit(3).all()
    
    if len(prev) < 2:
        return "Stable"
        
    scores = [float(p[0]) for p in prev]
    mean_prev = sum(scores) / len(scores)
    
    diff = current_score - mean_prev
    if diff > 3.0:
        return "Increasing"
    elif diff < -3.0:
        return "Decreasing"
    return "Stable"
