# Care Hospital Empanelment Manager

## Stack
- Backend: FastAPI 0.115, SQLAlchemy 2.0 async, Pydantic v2, Python 3.11
- Database: SQLite + aiosqlite locally (sqlite+aiosqlite:///./care_hospitals.db)
- Auth: JWT via python-jose, bcrypt, OAuth2 password flow
- Redis: redis-py 5.x for caching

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
