# Care Hospital Empanelment Manager

## Stack
- Backend: FastAPI 0.115, SQLAlchemy 2.0 async, Pydantic v2, Python 3.11
- Database: SQLite + aiosqlite locally (sqlite+aiosqlite:///./care_hospitals.db)
- Auth: JWT via python-jose, bcrypt, OAuth2 password flow
- Redis: redis-py 5.x for caching
- AI assistant: hybrid routing — local Ollama (llama3.2:3b) answers knowledge/info questions with zero API cost; Groq (llama-3.3-70b) handles tool/CRUD actions. If Ollama is unreachable, knowledge falls back to Groq-without-tools. System prompts and the router live server-side in `app/api/routes/ai_assistant.py`.
- Document OCR: EasyOCR (deep learning) primary with Tesseract fallback; pdfplumber for digital PDFs, pypdfium2 for scanned. Groq then structures the OCR text into hospital fields.

## Models
- Hospital: id(uuid), name, address, city, state, pincode, beds_count, cashless_enabled(bool), status(enum: active/suspended/deempanelled), empanelled_at(date), created_at, updated_at
- Specialty: id(uuid), hospital_id(FK), name, created_at
- Contract: id(uuid), hospital_id(FK), tpa_name, start_date, expiry_date, status(enum: active/expired/terminated), created_at
- AuditLog: id(uuid), hospital_id(FK nullable), action, changed_by, note(nullable), created_at
- User: id(uuid), email(unique), hashed_password, role(enum: admin/ops), is_active(bool)

## Conventions
- All PKs use uuid.uuid4 as default
- Async/await everywhere
- Return Pydantic schemas from routes, never raw ORM objects
- Soft delete only — set status=deempanelled, never hard delete
- Every write creates an AuditLog entry
- Use dependency injection for db session and current_user

## Running locally
Dependencies live in a project venv (isolated from conda base), not system Python:
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python scripts/seed_user.py        # first run only — creates admin@care.com / admin123
uvicorn app.main:app --reload      # http://127.0.0.1:8000
```
For local (zero-API) knowledge answers you need Ollama. The current Ollama
requires macOS 14 (Sonoma); this machine is Ventura 13, so the cask fails — use
the last Ventura-compatible release, v0.12.3, as a headless binary:
```bash
curl -L https://github.com/ollama/ollama/releases/download/v0.12.3/ollama-darwin.tgz -o /tmp/ollama.tgz
mkdir -p ~/.ollama-bin && tar -xzf /tmp/ollama.tgz -C ~/.ollama-bin
arch -arm64 ~/.ollama-bin/ollama serve            # native arm64 + Metal GPU; leave running
# then, in another shell:
arch -arm64 ~/.ollama-bin/ollama pull llama3.2:3b
```
A LaunchAgent at `~/Library/LaunchAgents/com.ollama.serve.plist` auto-starts the
server at login, so you don't have to run `serve` by hand. Don't let Ollama
update past 0.12.3 (newer builds are Sonoma-only).
Frontend: `cd frontend && npm install && npm run dev`.

## Environment note (this machine)
The local Python is x86_64 under Rosetta on an arm64 Mac, and the Command Line
Tools are too old to compile native code — so install only from prebuilt wheels.
The pinned versions matter: `opencv-python-headless==4.9.0.80`, `torch==2.2.2`,
`numpy<2`. EasyOCR must run with `quantize=False` (its default int8 kernels hit an
illegal instruction under Rosetta).
