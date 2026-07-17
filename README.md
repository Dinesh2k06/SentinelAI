# 🛡️ SentinelAI: Adaptive Banking Cyberthreat Simulator & AI Response Copilot

A premium, state-of-the-art cybersecurity monitoring, analysis, and simulation platform designed for modern banking infrastructures. SentinelAI blends real-time threat simulation, adaptive employee behavioral profiling, predictive risk scoring, and a conversational AI Security Copilot to detect, contain, and analyze operational threats.

---

## 🚀 Key System Components

### 🖥️ 1. Security Operations Center (SOC) Views
*   **Main Dashboard:** Dynamic visualizations of system activity, events per second (EPS), active simulator logs, risk score mappings, and geographical branch alerts.
*   **Behaviour Analytics:** Quantitative modeling of baseline learning progress, role-based behavioral stability metrics, multi-feature vectors, and deviation detection (behavioral drift).
*   **Digital Twin Emulation:** A detailed, stateful sandbox displaying real-time replica streams of employee activities, active devices, and current sessions compared against established baselines.
*   **Investigation Center:** Full incident tracking dashboards, log queries, playbook triggers, and visual alert diagnostics.
*   **Risk Intelligence:** Financial fraud checking, rule-based alerts, transaction monitoring, and transaction anomaly metrics.
*   **Response Center:** Active administrative lockouts, network block lists, connection throttling controls, quarantine management, and containment playbook logs.

### 🤖 2. Advanced Engines (Backend Core)
*   **AI Copilot Engine (`copilot_engine.py`):** Parses natural language security inquiries and issues live database responses (e.g., query lock histories, employee threat analyses, and playbook mitigations) in structured formats.
*   **AI Feature Extraction & Ingestion (`ai_engine.py`):** Automatically processes streaming activity events to build an 8-dimensional behavioral vector, establishing user baselines and signaling drift indicators.
*   **Stateful Security Response (`response_engine.py`):** Tracks and locks/restricts compromised accounts and terminals.
*   **Fraud Risk Scoring (`risk_engine.py`):** Evaluates transaction risks and flags policy breaches.
*   **Cyberthreat Simulator (`simulator.py`):** Generates non-blocking simulated user actions (ranging from benign daily routines to active exfiltration, credential abuse, or salami slicing attacks) across different roles and devices.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend UI** | React 19, TypeScript 6, Vite 8, Tailwind CSS 4, Framer Motion 12, Lucide Icons, Recharts 3 |
| **Backend API** | FastAPI, Python, SQLite, SQLAlchemy, PyJWT, passlib (bcrypt), python-dotenv |
| **Data & AI Engines** | NumPy, Pandas, Scikit-learn |

---

## 📦 Project Directory Layout

```
SentinelAI/
├── backend/                  # FastAPI Application Directory
│   ├── app/
│   │   ├── ai_engine.py      # Behavioral modeling & drift analysis
│   │   ├── auth.py           # JWT generation, verification, password hashing
│   │   ├── copilot_engine.py # Natural language parser & SOC Copilot AI
│   │   ├── database.py       # SQLAlchemy engine & session configurations
│   │   ├── main.py           # FastAPI server routes & setup lifecycle
│   │   ├── models.py         # SQLAlchemy Database Schema Definitions
│   │   ├── response_engine.py# Containment protocols & status management
│   │   ├── risk_engine.py    # Risk assessment & fraud checkers
│   │   ├── schemas.py        # Pydantic Request/Response models
│   │   ├── seed.py           # Database initialisation & demo generator
│   │   └── simulator.py      # Cyberthreat simulator thread loops
│   ├── .env                  # Database and JWT configurations
│   └── requirements.txt      # Backend Python dependencies
├── src/                      # Vite + React Frontend Directory
│   ├── assets/               # Branding assets & images
│   ├── components/           # Reusable widgets (e.g., AI Copilot sidebar, Branch Maps)
│   ├── context/              # Authentication & global application state
│   ├── pages/                # SOC Control Views (Dashboard, Behaviour, Twin, etc.)
│   ├── utils/                # HTTP API clients & date converters
│   ├── App.tsx               # Main routing gateway
│   └── main.tsx              # React mounting root
└── package.json              # Frontend package definitions
```

---

## ⚙️ Getting Started

### 🔌 Backend Setup

1.  **Navigate to the backend directory:**
    ```bash
    cd backend
    ```
2.  **Create and activate a virtual environment:**
    ```bash
    # On Windows (PowerShell):
    python -m venv venv
    .\venv\Scripts\Activate.ps1

    # On macOS/Linux:
    python3 -m venv venv
    source venv/bin/activate
    ```
3.  **Install dependencies:**
    ```bash
    pip install -r requirements.txt
    ```
4.  **Configure environment variables:**
    Verify the settings in `backend/.env`. (By default, a SQLite database `sentinelai.db` is configured along with secure HMAC secret keys).
5.  **Seed the database:**
    Pre-populate the banking branches, core users, and compliance simulation logs:
    ```bash
    python -m app.seed
    ```
6.  **Run the FastAPI server:**
    ```bash
    uvicorn app.main:app --reload --port 8000
    ```
    The API will now be running at `http://localhost:8000`.

### 🎨 Frontend Setup

1.  **Navigate to the root directory:**
    Ensure you are in the parent `SentinelAI` directory containing `package.json`.
2.  **Install Node dependencies:**
    ```bash
    npm install
    ```
3.  **Start the Vite development server:**
    ```bash
    npm run dev
    ```
    Open `http://localhost:5173` in your web browser.

---

## 🔑 Pre-Seeded Accounts

Use any of the following accounts to access the SentinelAI Security Operations Center:

| Role / Scope | Email | Password |
| :--- | :--- | :--- |
| **Super Admin (Default)** | `admin@sentinelai.com` | `Admin@123` |
| **Super Admin (Banking)** | `admin@sentinelai.bank` | `SentinelSecure2026!` |
| **Security Analyst** | `analyst@sentinelai.bank` | `SentinelSecure2026!` |
| **Database Administrator** | `dba@sentinelai.bank` | `SentinelSecure2026!` |
| **HR Executive** | `hr@sentinelai.bank` | `SentinelSecure2026!` |
| **Finance Officer** | `finance@sentinelai.bank` | `SentinelSecure2026!` |

---

## 🔒 Security & Compliance
*   **JWT Token Lifecycle:** Features dual-token security with automated background silent token rotation to preserve session stability.
*   **Brute-Force Lockouts:** Triggers stateful account locks if consecutive failed password attempts are recorded.
*   **Timezone Localization:** Handles multi-branch telemetry mapped accurately to Indian Standard Time (IST).
