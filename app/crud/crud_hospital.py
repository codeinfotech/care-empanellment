import uuid
from typing import Optional

from sqlalchemy import desc, func, select, update as sql_update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog, Hospital, HospitalStatus, Specialty
from app.schemas.hospital import BulkHospitalUpdate, HospitalCreate, HospitalUpdate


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


async def get_specialties(db: AsyncSession, hospital_id: uuid.UUID) -> list[Specialty]:
    result = await db.execute(
        select(Specialty)
        .where(Specialty.hospital_id == hospital_id)
        .order_by(Specialty.created_at)
    )
    return list(result.scalars().all())


async def get_audit_logs(db: AsyncSession, hospital_id: uuid.UUID) -> list[AuditLog]:
    result = await db.execute(
        select(AuditLog)
        .where(AuditLog.hospital_id == hospital_id)
        .order_by(desc(AuditLog.created_at))
        .limit(50)
    )
    return list(result.scalars().all())


async def bulk_update_hospitals(
    db: AsyncSession,
    data: BulkHospitalUpdate,
    updated_by: str,
) -> int:
    fields = {k: v for k, v in data.model_dump(exclude={"hospital_ids"}).items() if v is not None}
    if not fields or not data.hospital_ids:
        return 0

    await db.execute(
        sql_update(Hospital)
        .where(Hospital.id.in_(data.hospital_ids))
        .values(**fields)
    )

    note = ", ".join(f"{k}={v}" for k, v in fields.items())
    for hospital_id in data.hospital_ids:
        db.add(AuditLog(
            hospital_id=hospital_id,
            action="bulk_updated",
            changed_by=updated_by,
            note=note,
        ))

    await db.commit()
    return len(data.hospital_ids)
