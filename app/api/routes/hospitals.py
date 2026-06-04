import uuid
from datetime import date
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.crud.crud_contract import create_contract, get_contracts_for_hospital
from app.crud.crud_hospital import (
    bulk_update_hospitals,
    create_hospital,
    create_specialty,
    deempanel_hospital,
    get_audit_logs,
    get_hospital,
    get_hospitals,
    get_specialties,
    update_hospital,
)
from app.db.models import HospitalStatus, User
from app.db.session import get_db
from app.schemas.contract import ContractCreate, ContractResponse
from app.schemas.hospital import (
    AuditLogResponse,
    BulkHospitalUpdate,
    HospitalCreate,
    HospitalResponse,
    HospitalUpdate,
    SpecialtyCreate,
    SpecialtyResponse,
)

router = APIRouter(tags=["hospitals"])


class DeempanelRequest(BaseModel):
    reason: str


class ContractBody(BaseModel):
    tpa_name: str
    start_date: date
    expiry_date: date


@router.get("/")
async def list_hospitals(
    skip: int = 0,
    limit: int = 20,
    city: Optional[str] = None,
    state: Optional[str] = None,
    hospital_status: Optional[HospitalStatus] = Query(None, alias="status"),
    cashless_enabled: Optional[bool] = None,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospitals, total = await get_hospitals(db, skip, limit, city, state, hospital_status, cashless_enabled)
    return {
        "items": [HospitalResponse.model_validate(h).model_dump(mode="json") for h in hospitals],
        "total": total,
        "skip": skip,
        "limit": limit,
    }


@router.post("/", status_code=status.HTTP_201_CREATED, response_model=HospitalResponse)
async def create_hospital_route(
    data: HospitalCreate,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    current_user: Annotated[User, Depends(get_current_user)] = None,
):
    return await create_hospital(db, data, created_by=current_user.email)


@router.get("/{hospital_id}", response_model=HospitalResponse)
async def get_hospital_route(
    hospital_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return hospital


@router.patch("/bulk")
async def bulk_update_hospitals_route(
    data: BulkHospitalUpdate,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    current_user: Annotated[User, Depends(get_current_user)] = None,
):
    updated = await bulk_update_hospitals(db, data, updated_by=current_user.email)
    return {"updated": updated}


@router.patch("/{hospital_id}", response_model=HospitalResponse)
async def update_hospital_route(
    hospital_id: uuid.UUID,
    data: HospitalUpdate,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    current_user: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await update_hospital(db, hospital_id, data, updated_by=current_user.email)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return hospital


@router.delete("/{hospital_id}", response_model=HospitalResponse)
async def deempanel_hospital_route(
    hospital_id: uuid.UUID,
    body: DeempanelRequest,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    current_user: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await deempanel_hospital(db, hospital_id, reason=body.reason, updated_by=current_user.email)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return hospital


@router.post("/{hospital_id}/specialties", status_code=status.HTTP_201_CREATED, response_model=SpecialtyResponse)
async def add_specialty(
    hospital_id: uuid.UUID,
    data: SpecialtyCreate,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return await create_specialty(db, hospital_id, data.name)


@router.get("/{hospital_id}/contracts", response_model=list[ContractResponse])
async def list_contracts(
    hospital_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return await get_contracts_for_hospital(db, hospital_id)


@router.get("/{hospital_id}/specialties", response_model=list[SpecialtyResponse])
async def list_specialties(
    hospital_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return await get_specialties(db, hospital_id)


@router.get("/{hospital_id}/audit-logs", response_model=list[AuditLogResponse])
async def list_audit_logs(
    hospital_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    return await get_audit_logs(db, hospital_id)


@router.post("/{hospital_id}/contracts", status_code=status.HTTP_201_CREATED, response_model=ContractResponse)
async def create_contract_for_hospital(
    hospital_id: uuid.UUID,
    body: ContractBody,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _: Annotated[User, Depends(get_current_user)] = None,
):
    hospital = await get_hospital(db, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")
    data = ContractCreate(hospital_id=hospital_id, **body.model_dump())
    return await create_contract(db, data)
