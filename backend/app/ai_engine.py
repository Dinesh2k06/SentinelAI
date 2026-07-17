import json
import math
import random
from datetime import datetime
from app.timezone_helper import get_ist_time
from typing import List, Dict, Optional, Tuple
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session
from app import models

# =====================================================================
# EVENT INGESTION & FEATURE EXTRACTION PIPELINE
# =====================================================================

def process_event(db: Session, event: models.Event):
    """Processes an incoming event, updating the employee's behavioural baseline."""
    emp_id = event.employee_id
    role = event.role
    dept = event.department
    
    # 1. Fetch or initialize Learning Metrics
    metric = db.query(models.LearningMetric).filter(models.LearningMetric.employee_id == emp_id).first()
    if not metric:
        metric = models.LearningMetric(
            employee_id=emp_id,
            confidence=0.0,
            data_points_count=0,
            baseline_established=False
        )
        db.add(metric)
        db.flush()
        
    metric.data_points_count += 1
    # 100 data points = 100% learning confidence
    metric.confidence = min(1.0, metric.data_points_count / 100.0)
    
    # Establish baseline profile once we get 30 events
    if metric.data_points_count >= 30 and not metric.baseline_established:
        metric.baseline_established = True

    # 2. Fetch or initialize Behaviour Profile
    profile = db.query(models.BehaviourProfile).filter(models.BehaviourProfile.employee_id == emp_id).first()
    if not profile:
        profile = models.BehaviourProfile(
            employee_id=emp_id,
            role=role,
            department=dept,
            learning_confidence=0.0,
            stability=1.0,
            baseline_established=False,
            last_updated=get_ist_time(),
            profile_data=json.dumps(get_initial_stats_dict())
        )
        db.add(profile)
        db.flush()

    profile.learning_confidence = metric.confidence
    profile.baseline_established = metric.baseline_established
    profile.last_updated = get_ist_time()
    
    # Parse existing statistics
    stats = json.loads(profile.profile_data)
    
    # 3. Update Feature Stats
    update_stats(stats, event)
    
    # 4. Update Behavioural History Log (for timeline graphs)
    update_history(db, emp_id, event)

    # 5. Compile Behaviour Vector (8 features scaled 0.0 - 1.0)
    vector = compile_behaviour_vector(stats)
    
    # Establish baseline vector if not set yet and baseline is established
    if metric.baseline_established and "baseline_vector" not in stats:
        stats["baseline_vector"] = vector
        
    # Save stats back to profile
    profile.profile_data = json.dumps(stats)

    # 6. Calculate Stability
    # Stability = inverse standard deviation of schedules and file transfers
    profile.stability = calculate_stability(stats)

    # 7. Calculate Behaviour Drift
    drift_score = 0.0
    if "baseline_vector" in stats:
        drift_score = calculate_drift(vector, stats["baseline_vector"])
        
        # Log drift historical alert records if drift increases significantly
        # Check previous drift from database
        existing_fingerprint = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.employee_id == emp_id).first()
        if existing_fingerprint and abs(drift_score - existing_fingerprint.drift) > 0.15:
            # Shift warning details
            details = f"Behavior drift updated to {drift_score:.2f}. "
            if abs(vector[0] - stats["baseline_vector"][0]) > 0.1:
                details += "Significant shift in localized login schedules. "
            if abs(vector[1] - stats["baseline_vector"][1]) > 0.2:
                details += "Observed files export volumes growing relative to baseline thresholds."
                
            drift_log = models.BehaviourDrift(
                employee_id=emp_id,
                timestamp=get_ist_time(),
                drift_score=drift_score,
                details=details
            )
            db.add(drift_log)

    # 8. Fetch or initialize Behaviour Fingerprint
    fingerprint = db.query(models.BehaviourFingerprint).filter(models.BehaviourFingerprint.employee_id == emp_id).first()
    if not fingerprint:
        fingerprint = models.BehaviourFingerprint(
            employee_id=emp_id,
            behavior_vector=json.dumps(vector),
            stability=profile.stability,
            drift=drift_score,
            last_updated=get_ist_time()
        )
        db.add(fingerprint)
    else:
        fingerprint.behavior_vector = json.dumps(vector)
        fingerprint.stability = profile.stability
        fingerprint.drift = drift_score
        fingerprint.last_updated = get_ist_time()

    db.commit()

# =====================================================================
# STATISTICAL METRICS HELPERS
# =====================================================================

def get_initial_stats_dict() -> dict:
    return {
        "login_times": [],  # List of minutes from midnight
        "logout_times": [],
        "avg_login_time": 540.0,  # default 09:00 AM
        "avg_logout_time": 1080.0, # default 06:00 PM
        "total_activities": 0,
        "devices": {},
        "browsers": {},
        "operating_systems": {},
        "locations": {},
        "download_sizes": [],
        "upload_sizes": [],
        "avg_download_size": 0.0,
        "avg_upload_size": 0.0,
        "databases": {},
        "session_durations": [],
        "avg_session_length": 0.0,
        "night_events_count": 0,
        "weekend_events_count": 0,
        "failed_logins": 0,
        "total_logins": 0,
        "db_access_count": 0,
        "privilege_access_count": 0,
    }

def update_stats(stats: dict, event: models.Event):
    stats["total_activities"] += 1
    
    # Device / OS / Browser frequencies
    stats["devices"][event.device] = stats["devices"].get(event.device, 0) + 1
    stats["browsers"][event.browser] = stats["browsers"].get(event.browser, 0) + 1
    stats["operating_systems"][event.os] = stats["operating_systems"].get(event.os, 0) + 1
    stats["locations"][event.location] = stats["locations"].get(event.location, 0) + 1

    # Extract time offset (minutes from midnight)
    dt_local = event.timestamp
    minutes_from_midnight = dt_local.hour * 60 + dt_local.minute
    
    # Login / Logout tracker
    if event.activity == "Login":
        stats["total_logins"] += 1
        stats["login_times"].append(minutes_from_midnight)
        if len(stats["login_times"]) > 20:
            stats["login_times"].pop(0)
        stats["avg_login_time"] = float(np.mean(stats["login_times"]))
    elif event.activity == "Logout":
        stats["logout_times"].append(minutes_from_midnight)
        if len(stats["logout_times"]) > 20:
            stats["logout_times"].pop(0)
        stats["avg_logout_time"] = float(np.mean(stats["logout_times"]))

    # Download / Upload tracking
    if event.download_size > 0:
        stats["download_sizes"].append(event.download_size)
        if len(stats["download_sizes"]) > 20:
            stats["download_sizes"].pop(0)
        stats["avg_download_size"] = float(np.mean(stats["download_sizes"]))
        
    if event.upload_size > 0:
        stats["upload_sizes"].append(event.upload_size)
        if len(stats["upload_sizes"]) > 20:
            stats["upload_sizes"].pop(0)
        stats["avg_upload_size"] = float(np.mean(stats["upload_sizes"]))

    # Session persistence length
    # If the log is logout and we have previous log data, simulate session duration
    if event.activity == "Logout" and stats["login_times"]:
        # Duration between last login and this logout (approximate)
        last_login = stats["login_times"][-1]
        dur = minutes_from_midnight - last_login
        if dur > 0:
            stats["session_durations"].append(dur)
            if len(stats["session_durations"]) > 20:
                stats["session_durations"].pop(0)
            stats["avg_session_length"] = float(np.mean(stats["session_durations"]))

    # Night Activity (22:00 - 06:00)
    if dt_local.hour >= 22 or dt_local.hour < 6:
        stats["night_events_count"] += 1

    # Weekend Activity (Saturday=5, Sunday=6)
    if dt_local.weekday() >= 5:
        stats["weekend_events_count"] += 1

    # Database targets
    is_db = False
    if "DB" in event.target_resource or "Database" in event.target_resource or "Oracle" in event.target_resource:
        is_db = True
        stats["db_access_count"] += 1
        db_name = event.target_resource.split("->")[-1].strip()
        stats["databases"][db_name] = stats["databases"].get(db_name, 0) + 1

    # Privilege modifications
    if "Privilege" in event.activity or "Policy" in event.target_resource or "Admin" in event.target_resource:
        stats["privilege_access_count"] += 1
def update_history(db: Session, employee_id: str, event: models.Event):
    """Inserts or aggregates daily history record for timelines."""
    from app.timezone_helper import IST
    date_day = event.timestamp.astimezone(IST).date()
    dt_day = datetime(date_day.year, date_day.month, date_day.day, tzinfo=IST)
    
    hist = db.query(models.BehaviourHistory).filter(
        models.BehaviourHistory.employee_id == employee_id,
        models.BehaviourHistory.date_logged == dt_day
    ).first()
    
    minutes_offset = event.timestamp.hour * 60 + event.timestamp.minute
    
    if not hist:
        hist = models.BehaviourHistory(
            employee_id=employee_id,
            date_logged=dt_day,
            activity_count=1,
            avg_login_time_offset=float(minutes_offset) if event.activity == "Login" else 540.0,
            total_download_size=event.download_size,
            total_upload_size=event.upload_size
        )
        db.add(hist)
    else:
        hist.activity_count += 1
        hist.total_download_size += event.download_size
        hist.total_upload_size += event.upload_size
        if event.activity == "Login":
            # Running avg for daily login offsets
            hist.avg_login_time_offset = (hist.avg_login_time_offset + minutes_offset) / 2.0

def compile_behaviour_vector(stats: dict) -> List[float]:
    """Compiles 8 standardized features scaled from 0.0 to 1.0."""
    total = max(1, stats["total_activities"])
    
    # 1. Normalize Average Login Time (0 to 1440 minutes)
    v1 = stats.get("avg_login_time", 540.0) / 1440.0
    
    # 2. Normalize Download size (capped at 50MB)
    v2 = min(1.0, stats.get("avg_download_size", 0.0) / (50.0 * 1024 * 1024))
    
    # 3. Normalize Upload size (capped at 5MB)
    v3 = min(1.0, stats.get("avg_upload_size", 0.0) / (5.0 * 1024 * 1024))
    
    # 4. Night Activity Ratio
    v4 = stats.get("night_events_count", 0) / total
    
    # 5. Weekend Activity Ratio
    v5 = stats.get("weekend_events_count", 0) / total
    
    # 6. Database Usage Ratio
    v6 = stats.get("db_access_count", 0) / total
    
    # 7. Failed Login Ratio (mocked failed count vs logins)
    logins = max(1, stats.get("total_logins", 1))
    v7 = min(1.0, stats.get("failed_logins", 0) / logins)
    
    # 8. Activity Density (scaled relative to 150 events)
    v8 = min(1.0, stats.get("total_activities", 0) / 150.0)

    return [v1, v2, v3, v4, v5, v6, v7, v8]

def calculate_stability(stats: dict) -> float:
    """Calculates stability score (0.0 to 1.0) based on schedules and transfers."""
    # Low standard deviation of login times = high stability
    login_times = stats.get("login_times", [])
    if len(login_times) < 5:
        return 1.0  # high stability default for low counts
        
    std_login = np.std(login_times)
    # std_login of 15 mins (low) vs 180 mins (high)
    login_score = max(0.1, 1.0 - (std_login / 180.0))
    
    # Download variance contribution
    dl_sizes = stats.get("download_sizes", [])
    if dl_sizes:
        std_dl = np.std(dl_sizes)
        dl_score = max(0.1, 1.0 - (std_dl / (20.0 * 1024 * 1024)))
    else:
        dl_score = 1.0
        
    return float(0.7 * login_score + 0.3 * dl_score)

def calculate_drift(current: List[float], baseline: List[float]) -> float:
    """Calculates Euclidean distance between vectors scaled to a 0.0 - 1.0 range."""
    # Max possible distance for 8 dimensions (0 to 1 values) is sqrt(8) ~ 2.82
    dist = math.sqrt(sum((c - b) ** 2 for c, b in zip(current, baseline)))
    # Map to 0.0 - 1.0 range, capping if distance is extremely large
    return min(1.0, dist / 1.8)

# =====================================================================
# BEHAVIOURAL CLUSTERING MODULE (K-MEANS & PCA PROJECTION)
# =====================================================================

def cluster_employees_behaviour(db: Session) -> List[dict]:
    """Loads behavior vector fingerprints, executes KMeans, projects via PCA.
    Returns coordinates (x, y) mapping nodes on UI scatter grids.
    """
    fingerprints = db.query(models.BehaviourFingerprint).all()
    if len(fingerprints) < 5:
        # Fallback placeholder coordinates if too few entries have been registered
        results = []
        for i, fp in enumerate(fingerprints):
            emp = db.query(models.Employee).filter(models.Employee.employee_id == fp.employee_id).first()
            name = emp.name if emp else "Employee"
            role = emp.role if emp else "Role"
            dept = emp.department if emp else "Dept"
            
            # Simple circular distribution matching departments
            hash_dept = hash(dept) % 5
            angle = (i * 2 * math.pi / max(1, len(fingerprints))) + (hash_dept * 0.2)
            radius = 30 + (i * 2) % 40
            
            results.append({
                "employee_id": fp.employee_id,
                "name": name,
                "role": role,
                "department": dept,
                "x": math.cos(angle) * radius,
                "y": math.sin(angle) * radius,
                "cluster_id": hash_dept,
                "learning_confidence": 0.1,
                "drift_score": fp.drift
            })
        return results

    # 1. Parse behavior vectors
    emp_meta = []
    vectors = []
    
    for fp in fingerprints:
        try:
            vector_list = json.loads(fp.behavior_vector)
            if len(vector_list) == 8:
                emp = db.query(models.Employee).filter(models.Employee.employee_id == fp.employee_id).first()
                profile = db.query(models.BehaviourProfile).filter(models.BehaviourProfile.employee_id == fp.employee_id).first()
                confidence = profile.learning_confidence if profile else 0.0
                
                if emp:
                    emp_meta.append((fp.employee_id, emp.name, emp.role, emp.department, confidence, fp.drift))
                    vectors.append(vector_list)
        except Exception:
            continue

    if len(vectors) < 5:
        # Not enough valid vectors parsed
        return []

    # 2. Run standard KMeans clustering (K=5 clusters)
    from sklearn.cluster import KMeans
    from sklearn.decomposition import PCA
    
    X = np.array(vectors)
    kmeans = KMeans(n_clusters=5, random_state=42, n_init='auto')
    cluster_labels = kmeans.fit_predict(X)

    # 3. PCA Projection to 2D space
    pca = PCA(n_components=2)
    X_2d = pca.fit_transform(X)

    # 4. Standardize / scale coordinates to range [-80, 80] for canvas boundaries
    # Min-max scale vectors to [-1, 1] then multiply by 80
    x_coords = X_2d[:, 0]
    y_coords = X_2d[:, 1]
    
    def scale_coords(arr: np.ndarray) -> np.ndarray:
        span = arr.max() - arr.min()
        if span == 0:
            return np.zeros_like(arr)
        return ((arr - arr.min()) / span * 160) - 80

    x_scaled = scale_coords(x_coords)
    y_scaled = scale_coords(y_coords)

    # 5. Pack responses
    nodes = []
    for i, meta in enumerate(emp_meta):
        emp_id, name, role, dept, confidence, drift = meta
        nodes.append({
            "employee_id": emp_id,
            "name": name,
            "role": role,
            "department": dept,
            "x": float(x_scaled[i]),
            "y": float(y_scaled[i]),
            "cluster_id": int(cluster_labels[i]),
            "learning_confidence": confidence,
            "drift_score": drift
        })

    return nodes
