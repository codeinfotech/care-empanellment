import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict

from app.db.models import ContractStatus


class ContractCreate(BaseModel):
    hospital_id: uuid.UUID
    tpa_name: str
    start_date: date
    expiry_date: date


class ContractUpdate(BaseModel):
    tpa_name: Optional[str] = None
    expiry_date: Optional[date] = None
    status: Optional[ContractStatus] = None


class ContractResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    hospital_id: uuid.UUID
    tpa_name: str
    start_date: date
    expiry_date: date
    status: ContractStatus
    created_at: datetime
