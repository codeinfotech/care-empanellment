# Care Health Insurance — AI Empanelment Portal

An internal staff portal for managing hospital empanelments, TPA contracts, medical specialties, and audit history across the Care Health Insurance network. The system is built around a **local-first hybrid AI agent** that routes every chat message to either a free, offline local LLM or a cloud tool-calling agent — dynamically, with no user configuration required.

---

## Key Features

### Semantic Intent Routing
Every message sent to the assistant is classified server-side before any LLM call is made. Questions about Care Insurance products, plans, or portal usage go to a local model at zero API cost. Anything that reads or writes portal data — hospitals, contracts, specialties, audit logs — goes to the cloud agent with full tool calling.

### Local Knowledge Pipeline (Zero API Cost)
Factual queries are answered by a locally-running `llama3.2:3b` model via [Ollama](https://ollama.com). The full Care Health Insurance product catalogue (plans, coverage, network details, claim settlement ratios) is embedded in the server-side system prompt. No Groq tokens are consumed. If Ollama is unreachable, the system falls back to Groq-without-tools automatically.

### Cloud Action Pipeline (Groq + Native Tool Calling)
CRUD operations are handled by `llama-3.3-70b-versatile` on Groq with 14 native tool definitions: list/create/update/deempanel hospitals, manage TPA contracts, add specialties, run bulk updates, fetch audit logs, and retrieve dashboard statistics. The agent runs an agentic loop — it can chain multiple tool calls in a single user turn (e.g. look up a hospital ID, then update it). Falls back to `llama-3.1-8b-instant` if the 70b model hits its rate limit.

### Groq Client Hardening
The Groq HTTP client supports comma-separated key rotation, per-key dead-key tracking, exponential backoff on 429s, `retry-after` header parsing, and automatic retry on Groq's `tool_use_failed` error code (both the 200-body and 400-status variants).

### Deep Learning Document OCR
Drop a PDF or image of a hospital empanelment document into the chat. The pipeline:
1. **Digital PDF** — `pdfplumber` extracts the embedded text layer directly.
2. **Scanned PDF** — `pypdfium2` (bundled binary, no Poppler install) rasterises each page; EasyOCR reads it.
3. **Image** — EasyOCR (PyTorch deep learning) reads it directly.
4. **Fallback** — `tesseract` binary via stdin if EasyOCR cannot initialise.

The raw OCR text is then sent to Groq with a forced `extract_hospital` tool call, which structures it into typed fields (name, address, city, beds count, cashless flag, empanelment date). Every field is nullable so partial documents pass through. A confirmation card appears in the chat for the user to review and correct before the hospital is created.

### Milo — Animated Chat Widget
The assistant is surfaced as "Milo", a floating robot mascot. A launcher bubble morphs into a full chat panel via a CSS state machine (`data-open`, `data-stage`, `data-morph`). The animation (cape collapses into a header bar, Milo shrinks and docks into it) runs on pure CSS transitions with no JavaScript animation library. Autoplay triggers once on first visit via `localStorage`.

### Audit Trail
Every write operation (create, update, deempanel, bulk update) produces an immutable `AuditLog` row — who changed it, when, and with what note. Viewable per-hospital in the detail page.

---

## Tech Stack

### Frontend
| Library | Version | Role |
|---|---|---|
| React | 19.2 | UI framework |
| TypeScript | 6.0 | Type safety |
| Vite | 5.4 | Dev server + bundler |
| Tailwind CSS | 3.4 | Utility-first styling |
| TanStack Query | 5.x | Server state, caching, mutations |
| React Router | 7.x | Client-side routing |
| Axios | 1.x | HTTP client with auth interceptor |

### Backend
| Library | Version | Role |
|---|---|---|
| FastAPI | 0.115 | Async HTTP framework |
| SQLAlchemy | 2.0 | Async ORM (mapped columns) |
| aiosqlite | 0.20 | Async SQLite driver |
| Pydantic v2 | 2.9 | Request/response validation |
| python-jose | 3.3 | JWT creation and verification |
| bcrypt | 4.2 | Password hashing |
| httpx | 0.27 | Async HTTP client (Groq calls) |
| python-dotenv | 1.0 | `.env` loading |

### Local AI
| Component | Detail |
|---|---|
| Runtime | Ollama v0.12.3 (last Ventura-compatible release) |
| Model | `llama3.2:3b` — handles knowledge queries offline |
| Client | `ollama` Python package 0.6.2 |

### Cloud AI
| Component | Detail |
|---|---|
| Provider | Groq |
| Primary model | `llama-3.3-70b-versatile` — action/CRUD agent |
| Fallback model | `llama-3.1-8b-instant` — used when 70b is rate-limited |
| Protocol | OpenAI-compatible chat completions with native `tools` |

### Document OCR
| Library | Role |
|---|---|
| EasyOCR 1.7.2 | Primary deep-learning OCR engine |
| PyTorch 2.2.2 | EasyOCR runtime (pinned to last x86_64 wheel) |
| opencv-python-headless 4.9.0.80 | EasyOCR dependency (pinned) |
| pdfplumber 0.11.4 | Embedded-text PDF extraction |
| pypdfium2 5.9.0 | Scanned PDF rasterisation (no Poppler needed) |
| Pillow 10.4 | Image handling |
| tesseract (system) | Fallback OCR binary |

---

## Architecture

```
Browser (React 19 + Vite)
         │
         │  /api/* (Vite proxy → :8000)
         ▼
┌─────────────────────────────────────────────────────┐
│  FastAPI  (:8000)                                   │
│                                                     │
│  POST /ai/chat                                      │
│       │                                             │
│       ▼  _classify(messages)                        │
│   ┌───────────┐       ┌───────────────────────────┐ │
│   │ KNOWLEDGE │       │ ACTION                    │ │
│   │           │       │                           │ │
│   │ system:   │       │ system: AGENT_PROMPT      │ │
│   │ product   │       │ tools:  14 tool defs      │ │
│   │ catalogue │       │                           │ │
│   │     │     │       │  Groq llama-3.3-70b       │ │
│   │     ▼     │       │   → tool_calls?           │ │
│   │  Ollama   │       │     frontend executes     │ │
│   │  :11434   │       │     tool, sends result    │ │
│   │  3b model │       │   → finish_reason=stop    │ │
│   │  (local)  │       │     return text reply     │ │
│   └───────────┘       └───────────────────────────┘ │
│       │  OllamaUnavailable? fallback to Groq (no tools)       │
│                                                     │
│  POST /documents/parse                              │
│    pdfplumber / pypdfium2+EasyOCR → OCR text        │
│    → Groq forced tool call → HospitalExtraction     │
│                                                     │
│  /hospitals  /contracts  /auth                      │
│    SQLAlchemy async → SQLite (care_hospitals.db)    │
└─────────────────────────────────────────────────────┘
```

**Classification rule:** if the last user message contains any of ~25 portal-operation keywords (`hospital`, `contract`, `empanel`, `beds`, `update`, `list`, `add`, etc.) → ACTION route. Everything else → KNOWLEDGE route. A trailing `tool` message always forces ACTION (mid-loop continuation).

---

## Prerequisites

- **Python 3.11** with a virtual environment
- **Node.js 18+** and npm
- **Groq API key** — free tier at [console.groq.com](https://console.groq.com)
- **Ollama** for local knowledge answers (optional but recommended)

> **macOS note:** The backend Python is expected to be x86_64 (runs under Rosetta 2 on Apple Silicon). The pinned wheel versions in `requirements.txt` (`torch==2.2.2`, `opencv-python-headless==4.9.0.80`, `numpy<2`) are the last releases that ship prebuilt x86_64-macOS wheels. Do not upgrade them without testing native compilation.

> **Ollama on macOS 13 Ventura:** Current Ollama releases require macOS 14 (Sonoma). Use the last Ventura-compatible build:
> ```bash
> curl -L https://github.com/ollama/ollama/releases/download/v0.12.3/ollama-darwin.tgz \
>   -o /tmp/ollama.tgz
> mkdir -p ~/.ollama-bin && tar -xzf /tmp/ollama.tgz -C ~/.ollama-bin
> arch -arm64 ~/.ollama-bin/ollama serve   # leave running in a terminal
> # in a second terminal:
> arch -arm64 ~/.ollama-bin/ollama pull llama3.2:3b
> ```

---

## Setup & Installation

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd care-hospital-manager
```

### 2. Backend

```bash
# Create and activate a project-local virtual environment
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate

# Install dependencies
# The pinned versions matter — EasyOCR, torch, and opencv must match
# the prebuilt x86_64-macOS wheels to avoid source compilation.
pip install -r requirements.txt

# Seed the initial admin account (run once)
python scripts/seed_user.py
# Creates: admin@care.com / admin123

# Start the API server
uvicorn app.main:app --reload
# → http://127.0.0.1:8000
# → http://127.0.0.1:8000/docs  (Swagger UI)
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173
```

### 4. Ollama (optional — zero-cost knowledge answers)

```bash
# macOS 14+ (Sonoma):
brew install --cask ollama
ollama pull llama3.2:3b

# macOS 13 Ventura — use the pinned binary (see Prerequisites above)
# Then pull the model and leave `ollama serve` running.
```

If Ollama is not running, knowledge questions automatically fall back to Groq (uses API tokens). Set `OLLAMA_FALLBACK_TO_GROQ=false` in `.env` to surface a hard error instead.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | Yes | `sqlite+aiosqlite:///./care_hospitals.db` | SQLAlchemy async connection string |
| `SECRET_KEY` | Yes | — | Long random string for JWT signing |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `60` | JWT lifetime |
| `GROQ_API_KEYS` | Yes | — | Comma-separated Groq API keys. Multiple keys are rotated on rate limits. |
| `REDIS_URL` | No | `redis://localhost:6379/0` | Reserved for caching (not yet used in routes) |
| `OLLAMA_BASE_URL` | No | `http://localhost:11434` | Ollama runtime address |
| `OLLAMA_MODEL` | No | `llama3.2:3b` | Model name to use for knowledge queries |
| `OLLAMA_FALLBACK_TO_GROQ` | No | `true` | Fall back to Groq if Ollama is unreachable |

**Minimum `.env` to run:**
```dotenv
DATABASE_URL=sqlite+aiosqlite:///./care_hospitals.db
SECRET_KEY=replace-with-a-long-random-string
GROQ_API_KEYS=gsk_your_groq_key_here
```

---

## Project Structure

```
care-hospital-manager/
├── app/
│   ├── main.py                  # FastAPI app, CORS, router registration
│   ├── api/routes/
│   │   ├── ai_assistant.py      # Hybrid AI router (Ollama ↔ Groq)
│   │   ├── auth.py              # POST /auth/token
│   │   ├── hospitals.py         # Hospital CRUD endpoints
│   │   ├── contracts.py         # Contract endpoints
│   │   └── documents.py         # OCR pipeline
│   ├── core/
│   │   ├── config.py            # Pydantic settings (reads .env)
│   │   ├── security.py          # JWT + bcrypt
│   │   ├── groq_client.py       # Hardened Groq client (key rotation, retries)
│   │   └── ollama_client.py     # Local Ollama client
│   ├── crud/
│   │   ├── crud_hospital.py     # Hospital DB operations (always writes audit log)
│   │   └── crud_contract.py     # Contract DB operations
│   ├── db/
│   │   ├── models.py            # SQLAlchemy ORM models
│   │   └── session.py           # Async engine + get_db dependency
│   └── schemas/
│       ├── hospital.py          # Pydantic I/O models for hospitals
│       └── contract.py          # Pydantic I/O models for contracts
├── frontend/
│   └── src/
│       ├── api/client.ts        # Axios instance with auth interceptor
│       ├── App.tsx              # Route definitions + ProtectedRoute
│       ├── main.tsx             # React root (Router + QueryClient)
│       ├── components/
│       │   ├── Layout.tsx       # Sidebar + top bar + Milo mount
│       │   └── milo/
│       │       ├── assistant.ts     # Tool defs + executeTool (the AI seam)
│       │       ├── MiloArt.tsx      # Milo SVG character (full + face)
│       │       ├── MiloChatBot.tsx  # Animated widget state machine
│       │       └── milo.css         # Scoped CSS (bubble→morph→chat)
│       └── pages/
│           ├── LoginPage.tsx
│           ├── DashboardPage.tsx
│           ├── HospitalsPage.tsx
│           ├── HospitalDetailPage.tsx
│           └── ContractsPage.tsx
├── scripts/seed_user.py         # Creates admin@care.com / admin123
├── requirements.txt
└── .env.example
```

---

## Default Credentials

After running `python scripts/seed_user.py`:

| Field | Value |
|---|---|
| Email | `admin@care.com` |
| Password | `admin123` |
| Role | `admin` |

---

## API Reference

Interactive Swagger docs available at `http://127.0.0.1:8000/docs` when the backend is running.

| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/token` | Login — returns JWT |
| `GET` | `/hospitals/` | List hospitals (filters: city, state, status, cashless) |
| `POST` | `/hospitals/` | Create hospital |
| `GET` | `/hospitals/{id}` | Get single hospital |
| `PATCH` | `/hospitals/{id}` | Update hospital fields |
| `DELETE` | `/hospitals/{id}` | Deempanel (soft delete) |
| `PATCH` | `/hospitals/bulk` | Bulk update multiple hospitals |
| `GET` | `/hospitals/{id}/contracts` | List contracts for a hospital |
| `POST` | `/hospitals/{id}/contracts` | Add contract |
| `GET` | `/hospitals/{id}/specialties` | List specialties |
| `POST` | `/hospitals/{id}/specialties` | Add specialty |
| `GET` | `/hospitals/{id}/audit-logs` | View audit trail |
| `GET` | `/contracts/expiring` | Contracts expiring within N days |
| `PATCH` | `/contracts/{id}` | Update contract |
| `POST` | `/ai/chat` | Hybrid AI chat (knowledge or action) |
| `POST` | `/documents/parse` | OCR a PDF/image → structured hospital fields |

---

## Design Decisions

**Why SQLite?** Zero-config for local development. The async driver (`aiosqlite`) keeps it non-blocking. Swap `DATABASE_URL` to a Postgres connection string and the rest of the code is unchanged.

**Why two AI models?** The 3B local model is fast, free, and sufficient for factual Q&A against a fixed knowledge base. It cannot reliably produce native tool-call JSON — that requires the 70B cloud model. Splitting the routes means knowledge queries never touch the Groq quota.

**Why is the system prompt server-side?** The frontend sends raw messages; the backend prepends the appropriate system prompt before any LLM call. This means prompts can be updated without a frontend deploy, and neither prompt leaks to the client.

**Why soft delete?** `status=deempanelled` preserves audit history and contract records. A hospital can be reactivated without data loss. Hard deletes are intentionally not exposed.

**Why `assistant.ts` is isolated?** All tool definitions and the `executeTool` dispatcher live in one file. To wire Milo to a different backend (streaming, different model, internal API) change only that file — the widget component is unaware of transport details.
