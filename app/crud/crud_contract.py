import uuid
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Contract, ContractStatus
from app.schemas.contract import ContractCreate, ContractUpdate


async def create_contract(db: AsyncSession, data: ContractCreate) -> Contract:
    contract = Contract(**data.model_dump())
    db.add(contract)
    await db.commit()
    await db.refresh(contract)
    return contract


async def get_contracts_for_hospital(db: AsyncSession, hospital_id: uuid.UUID) -> list[Contract]:
    result = await db.execute(
        select(Contract).where(Contract.hospital_id == hospital_id)
    )
    return list(result.scalars().all())


async def update_contract(
    db: AsyncSession,
    contract_id: uuid.UUID,
    data: ContractUpdate,
) -> Contract | None:
    result = await db.execute(select(Contract).where(Contract.id == contract_id))
    contract = result.scalar_one_or_none()
    if contract is None:
        return None

    for field, value in data.model_dump(exclude_none=True).items():
        setattr(contract, field, value)

    await db.commit()
    await db.refresh(contract)
    return contract


async def get_expiring_contracts(db: AsyncSession, days: int) -> list[Contract]:
    cutoff = date.today() + timedelta(days=days)
    result = await db.execute(
        select(Contract).where(
            Contract.expiry_date <= cutoff,
            Contract.status == ContractStatus.active,
        )
    )
    return list(result.scalars().all())
