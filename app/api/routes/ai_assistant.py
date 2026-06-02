from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from groq import AsyncGroq
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user
from app.db.models import AuditLog, Contract, ContractStatus, Hospital, User
from app.db.session import get_db

router = APIRouter(tags=["ai"])

SYSTEM_PROMPT = (
    "You are an internal ops assistant for Care Health Insurance hospital network management. "
    "Answer questions using only the data context provided. Be concise and direct."
)


class QueryRequest(BaseModel):
    question: str


class QueryResponse(BaseModel):
    answer: str


async def _gather_context(db: AsyncSession) -> str:
    # Total hospital count
    total_result = await db.execute(select(func.count()).select_from(Hospital))
    total_hospitals = total_result.scalar_one()

    # Count by status
    status_result = await db.execute(
        select(Hospital.status, func.count()).group_by(Hospital.status)
    )
    status_counts = {row[0].value: row[1] for row in status_result.all()}

    # Contracts expiring in next 30 days (active only)
    cutoff = date.today() + timedelta(days=30)
    expiring_result = await db.execute(
        select(func.count()).select_from(Contract).where(
            Contract.expiry_date <= cutoff,
            Contract.status == ContractStatus.active,
        )
    )
    expiring_count = expiring_result.scalar_one()

    # Last 5 audit log entries
    audit_result = await db.execute(
        select(AuditLog.action, AuditLog.changed_by, AuditLog.created_at)
        .order_by(AuditLog.created_at.desc())
        .limit(5)
    )
    audit_rows = audit_result.all()
    audit_lines = "\n".join(
        f"  - [{row.created_at}] {row.action} by {row.changed_by}"
        for row in audit_rows
    ) or "  (none)"

    return (
        f"NETWORK SUMMARY\n"
        f"Total hospitals: {total_hospitals}\n"
        f"By status: active={status_counts.get('active', 0)}, "
        f"suspended={status_counts.get('suspended', 0)}, "
        f"deempanelled={status_counts.get('deempanelled', 0)}\n"
        f"Active contracts expiring in 30 days: {expiring_count}\n"
        f"\nRECENT AUDIT LOG (last 5 entries):\n{audit_lines}"
    )


@router.post("/query", response_model=QueryResponse)
async def query_assistant(
    body: QueryRequest,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    context = await _gather_context(db)

    client = AsyncGroq(api_key=settings.GROQ_API_KEY)
    response = await client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        max_tokens=512,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Context:\n{context}\n\nQuestion: {body.question}"},
        ],
    )

    return QueryResponse(answer=response.choices[0].message.content)
