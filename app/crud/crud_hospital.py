import uuid
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog, Hospital, HospitalStatus, Specialty
from app.schemas.hospital import HospitalCreate, HospitalUpdate


async def create_hospital(db: AsyncSession, data: HospitalCreate, created_by: str) -> Hospital:
    hospital = Hospital(**data.model_dump())
    db.add(hospital)
    await db.flush()  # populate hospital.id before creating audit log

    audit = AuditLog(
        hospital_id=hospital.id,
        action="created",
        changed_by=created_by,
    )
    db.add(audit)
    await db.commit()
    await db.refresh(hospital)
    return hospital


async def get_hospital(db: AsyncSession, hospital_id: uuid.UUID) -> Hospital | None:
    result = await db.execute(select(Hospital).where(Hospital.id == hospital_id))
    return result.scalar_one_or_none()


async def get_hospitals(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 20,
    city: Optional[str] = None,
    state: Optional[str] = None,
    status: Optional[HospitalStatus] = None,
    cashless_enabled: Optional[bool] = None,
) -> tuple[list[Hospital], int]:
    query = select(Hospital)
    if city is not None:
        query = query.where(Hospital.city == city)
    if state is not None:
        query = query.where(Hospital.state == state)
    if status is not None:
        query = query.where(Hospital.status == status)
    if cashless_enabled is not None:
        query = query.where(Hospital.cashless_enabled == cashless_enabled)

    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar_one()

    rows = await db.execute(query.offset(skip).limit(limit))
    return list(rows.scalars().all()), total


async def update_hospital(
    db: AsyncSession,
    hospital_id: uuid.UUID,
    data: HospitalUpdate,
    updated_by: str,
) -> Hospital | None:
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        return None

    for field, value in data.model_dump(exclude_none=True).items():
        setattr(hospital, field, value)

    audit = AuditLog(
        hospital_id=hospital.id,
        action="updated",
        changed_by=updated_by,
    )
    db.add(audit)
    await db.commit()
    await db.refresh(hospital)
    return hospital


async def deempanel_hospital(
    db: AsyncSession,
    hospital_id: uuid.UUID,
    reason: str,
    updated_by: str,
) -> Hospital | None:
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        return None

    hospital.status = HospitalStatus.deempanelled

    audit = AuditLog(
        hospital_id=hospital.id,
        action="deempanelled",
        changed_by=updated_by,
        note=reason,
    )
    db.add(audit)
    await db.commit()
    await db.refresh(hospital)
    return hospital


async def create_specialty(db: AsyncSession, hospital_id: uuid.UUID, name: str) -> Specialty:
    specialty = Specialty(hospital_id=hospital_id, name=name)
    db.add(specialty)
    await db.commit()
    await db.refresh(specialty)
    return specialty
