import random
from datetime import datetime, timedelta
from app.database import Base, engine, SessionLocal
from app import models, auth
from app.timezone_helper import get_ist_time

# Lists of details for AI employee generation
FIRST_NAMES = [
    "James", "Mary", "John", "Patricia", "Robert", "Jennifer", "Michael", "Linda", "William", "Elizabeth",
    "David", "Barbara", "Richard", "Susan", "Joseph", "Jessica", "Thomas", "Sarah", "Charles", "Karen",
    "Christopher", "Nancy", "Daniel", "Lisa", "Matthew", "Betty", "Anthony", "Margaret", "Mark", "Sandra",
    "Donald", "Ashley", "Steven", "Kimberly", "Paul", "Emily", "Andrew", "Donna", "Joshua", "Michelle",
    "Kenneth", "Carol", "Kevin", "Amanda", "Brian", "Melissa", "George", "Deborah", "Timothy", "Stephanie"
]

LAST_NAMES = [
    "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez",
    "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin",
    "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson",
    "Walker", "Young", "Allen", "King", "Wright", "Scott", "Torres", "Nguyen", "Hill", "Flores",
    "Green", "Adams", "Nelson", "Baker", "Hall", "Rivera", "Campbell", "Mitchell", "Carter", "Roberts"
]

ROLES_DEPTS = [
    ("Database Administrator", "Database Systems"),
    ("Network Administrator", "Network Engineering"),
    ("Security Analyst", "Security Operations Center"),
    ("Finance Officer", "Finance & Accounting"),
    ("HR Executive", "Human Resources"),
    ("Loan Officer", "Retail Banking Loans"),
    ("Branch Manager", "Branch Operations"),
    ("IT Support", "IT Infrastructure Support"),
    ("Cloud Administrator", "Cloud Platforms"),
    ("Auditor", "Risk & Compliance Audit")
]

DEVICES_POOL = [
    ("ThinkPad T14 Gen 4", "Windows 11 Enterprise", "Chrome Browser"),
    ("MacBook Pro 16", "macOS Sonoma", "Safari Browser"),
    ("Dell Latitude 5440", "Windows 11 Enterprise", "Edge Browser"),
    ("HP EliteBook 840", "Windows 11 Enterprise", "Chrome Browser"),
    ("ThinkPad X1 Carbon", "Linux Ubuntu 22.04", "Firefox Browser")
]

def get_working_hours_by_role(role: str) -> tuple:
    r = role.lower()
    if "database" in r or "dba" in r:
        return "08:45", "17:45"
    elif "hr" in r or "human resources" in r:
        return "09:30", "18:30"
    elif "finance" in r:
        return "09:00", "18:00"
    elif "manager" in r:
        return "08:30", "17:30"
    else:
        return "09:00", "18:00"

def seed_db():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        # 1. Standard seed password
        default_pwd = "SentinelSecure2026!"
        hashed_pwd = auth.get_password_hash(default_pwd)

        # 2. Seed Branches
        branches_data = [
            {"name": "New Delhi Branch HQ", "code": "DEL-HQ", "location": "New Delhi, India", "timezone_offset": 0},
            {"name": "Mumbai Treasury Hub", "code": "BOM-HQ", "location": "Mumbai, India", "timezone_offset": 0},
            {"name": "Kolkata Clearing Office", "code": "CCU-HQ", "location": "Kolkata, India", "timezone_offset": 0},
            {"name": "Bengaluru Dev Center", "code": "BLR-DEV", "location": "Bengaluru, India", "timezone_offset": 0},
            {"name": "Chennai Admin Center", "code": "MAA-HQ", "location": "Chennai, India", "timezone_offset": 0}
        ]

        print("Seeding Banking Branches...")
        seeded_branches = []
        for b_entry in branches_data:
            existing = db.query(models.Branch).filter(models.Branch.code == b_entry["code"]).first()
            if not existing:
                br = models.Branch(
                    name=b_entry["name"], 
                    code=b_entry["code"], 
                    location=b_entry["location"],
                    timezone_offset=b_entry["timezone_offset"]
                )
                db.add(br)
                db.flush()
                seeded_branches.append(br)
            else:
                seeded_branches.append(existing)
        
        db.commit()

        # 3. Seed Core Users (Phase 1 Accounts)
        users_data = [
            {
                "email": "admin@sentinelai.bank",
                "name": "Alex Mercer",
                "department": "Cyber Security",
                "role": "Super Admin",
                "employee_id": "EMP-ADMIN-01",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "analyst@sentinelai.bank",
                "name": "Sarah Connor",
                "department": "Security Operations Center",
                "role": "Security Analyst", # mapped cleanly to simulator role
                "employee_id": "EMP-SOC-02",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "dba@sentinelai.bank",
                "name": "David Miller",
                "department": "Database Systems",
                "role": "Database Administrator",
                "employee_id": "EMP-DBA-03",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "netadmin@sentinelai.bank",
                "name": "John Doe",
                "department": "Network Engineering",
                "role": "Network Administrator",
                "employee_id": "EMP-NET-04",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "hr@sentinelai.bank",
                "name": "Emma Watson",
                "department": "Human Resources",
                "role": "HR Executive",
                "employee_id": "EMP-HR-05",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "finance@sentinelai.bank",
                "name": "Robert Downey",
                "department": "Finance & Accounting",
                "role": "Finance Officer",
                "employee_id": "EMP-FIN-06",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "manager@sentinelai.bank",
                "name": "Bruce Wayne",
                "department": "Executive Management",
                "role": "Branch Manager",
                "employee_id": "EMP-MGR-07",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            # Edge Cases
            {
                "email": "inactive@sentinelai.bank",
                "name": "Inactive User",
                "department": "Suspended Accounts",
                "role": "Security Analyst",
                "employee_id": "EMP-SUS-08",
                "is_active": False,
                "is_locked": False,
                "password_changed_at": get_ist_time()
            },
            {
                "email": "locked@sentinelai.bank",
                "name": "Locked User",
                "department": "Security Violations",
                "role": "Database Administrator",
                "employee_id": "EMP-LOCK-09",
                "is_active": True,
                "is_locked": True,
                "locked_until": get_ist_time() + timedelta(hours=1),
                "password_changed_at": get_ist_time()
            },
            {
                "email": "expired@sentinelai.bank",
                "name": "Expired Password User",
                "department": "Compliance Testing",
                "role": "Branch Manager",
                "employee_id": "EMP-EXP-10",
                "is_active": True,
                "is_locked": False,
                "password_changed_at": get_ist_time() - timedelta(days=120)
            }
        ]

        print("Seeding core user profiles and linking simulation entities...")
        user_employees_count = 0
        for entry in users_data:
            # 1. Create or fetch User
            existing_user = db.query(models.User).filter(models.User.email == entry["email"]).first()
            if not existing_user:
                user = models.User(
                    email=entry["email"],
                    hashed_password=hashed_pwd,
                    is_active=entry["is_active"],
                    is_locked=entry["is_locked"],
                    locked_until=entry.get("locked_until"),
                    password_changed_at=entry["password_changed_at"],
                    failed_login_attempts=0
                )
                db.add(user)
                db.flush()
                
                # Link profile
                profile = models.EmployeeProfile(
                    user_id=user.id,
                    name=entry["name"],
                    department=entry["department"],
                    role=entry["role"],
                    employee_id=entry["employee_id"],
                    avatar_url=f"https://api.dicebear.com/7.x/bottts/svg?seed={entry['name'].replace(' ', '')}"
                )
                db.add(profile)
            else:
                user = existing_user

            # 2. Create simulator Employee mapping if not exists
            existing_emp = db.query(models.Employee).filter(models.Employee.employee_id == entry["employee_id"]).first()
            if not existing_emp:
                branch = random.choice(seeded_branches)
                
                # Pick a device blueprint
                dev_model, dev_os, dev_browser = random.choice(DEVICES_POOL)
                
                emp_role = entry["role"] if entry["role"] != "Super Admin" else "Security Analyst"
                start_t, end_t = get_working_hours_by_role(emp_role)
                emp = models.Employee(
                    employee_id=entry["employee_id"],
                    name=entry["name"],
                    role=emp_role,
                    department=entry["department"],
                    working_hours_start=start_t,
                    working_hours_end=end_t,
                    preferred_device=dev_model,
                    trusted_device=dev_model,
                    office_location=branch.location,
                    branch_id=branch.id,
                    user_id=user.id,
                    behavior_profile=json.dumps({"schedules": "standard", "intensity": "normal"})
                )
                db.add(emp)
                db.flush()
                
                # Add default device signature
                fp = "fp_user_" + "".join(random.choice("0123456789abcdef") for _ in range(12))
                device = models.Device(
                    employee_id=emp.id,
                    device_fingerprint=fp,
                    device_name=dev_model,
                    os=dev_os,
                    browser=dev_browser,
                    ip_address="10.150.1." + str(random.randint(10, 254)),
                    is_trusted=True
                )
                db.add(device)
                user_employees_count += 1
        
        db.commit()
        print(f"Created {user_employees_count} simulator entities mapped to primary users.")

        # 4. Generate AI Employees to match total 100 employees
        current_emps_count = db.query(models.Employee).count()
        needed_ai = 100 - current_emps_count
        
        if needed_ai > 0:
            print(f"Generating {needed_ai} AI simulated employees...")
            seeded_ai_count = 0
            
            for i in range(needed_ai):
                first_name = random.choice(FIRST_NAMES)
                last_name = random.choice(LAST_NAMES)
                full_name = f"{first_name} {last_name}"
                
                # Prevent duplicate employee id
                while True:
                    emp_code = f"EMP-AI-{random.randint(1000, 9999)}"
                    existing = db.query(models.Employee).filter(models.Employee.employee_id == emp_code).first()
                    if not existing:
                        break
                
                role, dept = random.choice(ROLES_DEPTS)
                branch = random.choice(seeded_branches)
                dev_model, dev_os, dev_browser = random.choice(DEVICES_POOL)

                start_t, end_t = get_working_hours_by_role(role)
                emp = models.Employee(
                    employee_id=emp_code,
                    name=full_name,
                    role=role,
                    department=dept,
                    working_hours_start=start_t,
                    working_hours_end=end_t,
                    preferred_device=dev_model,
                    trusted_device=dev_model,
                    office_location=branch.location,
                    branch_id=branch.id,
                    user_id=None,
                    behavior_profile=json.dumps({"schedules": "active_shift", "intensity": "normal"})
                )
                db.add(emp)
                db.flush()

                # Register device
                fp = "fp_ai_" + "".join(random.choice("0123456789abcdef") for _ in range(12))
                device = models.Device(
                    employee_id=emp.id,
                    device_fingerprint=fp,
                    device_name=dev_model,
                    os=dev_os,
                    browser=dev_browser,
                    ip_address="10.150." + str(random.randint(2, 5)) + "." + str(random.randint(10, 254)),
                    is_trusted=True
                )
                db.add(device)
                seeded_ai_count += 1
            
            db.commit()
            print(f"Successfully populated {seeded_ai_count} simulated AI profiles.")

        print("Total Employee Registry Count:", db.query(models.Employee).count())
        print("Database seed operation successfully complete.")
    except Exception as e:
        print(f"Error during database seed execution: {e}")
        db.rollback()
    finally:
        db.close()


def ensure_admin():
    """
    Idempotently ensure the primary SOC admin account exists in the database.
    Called every time the application starts.  If the account already exists
    it is left completely untouched (email, password, role, department).

    Credentials
    -----------
    Email    : admin@sentinelai.com
    Password : Admin@123  (bcrypt-hashed via auth.get_password_hash)
    Role     : Super Admin
    Dept     : Security Operations Center
    """
    import json as _json
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ADMIN_EMAIL    = "admin@sentinelai.com"
        ADMIN_PASSWORD = "Admin@123"
        ADMIN_NAME     = "SentinelAI Admin"
        ADMIN_DEPT     = "Security Operations Center"
        ADMIN_ROLE     = "Super Admin"
        ADMIN_EMP_ID   = "EMP-ADMIN-00"

        existing = db.query(models.User).filter(models.User.email == ADMIN_EMAIL).first()
        if existing:
            print(f"[ensure_admin] Admin account already exists: {ADMIN_EMAIL}")
            return

        print(f"[ensure_admin] Creating admin account: {ADMIN_EMAIL}")
        hashed = auth.get_password_hash(ADMIN_PASSWORD)

        user = models.User(
            email=ADMIN_EMAIL,
            hashed_password=hashed,
            is_active=True,
            is_locked=False,
            failed_login_attempts=0,
            password_changed_at=get_ist_time()
        )
        db.add(user)
        db.flush()

        profile = models.EmployeeProfile(
            user_id=user.id,
            name=ADMIN_NAME,
            department=ADMIN_DEPT,
            role=ADMIN_ROLE,
            employee_id=ADMIN_EMP_ID,
            avatar_url=f"https://api.dicebear.com/7.x/bottts/svg?seed=SentinelAIAdmin"
        )
        db.add(profile)

        # Fetch any existing branch to bind the simulator employee; fall back gracefully
        branch = db.query(models.Branch).first()

        dev_model, dev_os, dev_browser = ("ThinkPad X1 Carbon", "Windows 11 Enterprise", "Chrome Browser")
        emp = models.Employee(
            employee_id=ADMIN_EMP_ID,
            name=ADMIN_NAME,
            role="Security Analyst",        # Simulator-safe role (Super Admin has no sim template)
            department=ADMIN_DEPT,
            working_hours_start="08:00",
            working_hours_end="20:00",
            preferred_device=dev_model,
            trusted_device=dev_model,
            office_location=branch.location if branch else "New Delhi, India",
            branch_id=branch.id if branch else None,
            user_id=user.id,
            behavior_profile=_json.dumps({"schedules": "admin", "intensity": "low"})
        )
        db.add(emp)
        db.flush()

        fp = "fp_admin_" + "".join(random.choice("0123456789abcdef") for _ in range(12))
        device = models.Device(
            employee_id=emp.id,
            device_fingerprint=fp,
            device_name=dev_model,
            os=dev_os,
            browser=dev_browser,
            ip_address="10.0.0.1",
            is_trusted=True
        )
        db.add(device)

        db.commit()
        print(f"[ensure_admin] Admin account created successfully.")
        print(f"[ensure_admin]   Email    : {ADMIN_EMAIL}")
        print(f"[ensure_admin]   Password : {ADMIN_PASSWORD}  (stored as bcrypt hash)")
        print(f"[ensure_admin]   Role     : {ADMIN_ROLE}")
        print(f"[ensure_admin]   Dept     : {ADMIN_DEPT}")
    except Exception as e:
        print(f"[ensure_admin] ERROR: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    import json
    seed_db()
    ensure_admin()
