import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.crud.crud_contract import get_expiring_contracts, update_contract
from app.db.models import User
from app.db.session import get_db
from app.schemas.contract import ContractResponse, ContractUpdate

router = APIRouter(tags=["contracts"])


# /expiring must be registered before /{contract_id} so FastAPI doesn't
# try to parse the literal "expiring" as a UUID
@router.get("/expiring", response_model=list[ContractResponse])
async def list_expiring_contracts(
    days: int = 30,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    return await get_expiring_contracts(db, days)


@router.patch("/{contract_id}", response_model=ContractResponse)
async def update_contract_route(
    contract_id: uuid.UUID,
    data: ContractUpdate,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    contract = await update_contract(db, contract_id, data)
    if contract is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    return contract
