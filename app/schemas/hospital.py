import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict

from app.db.models import HospitalStatus


class HospitalCreate(BaseModel):
    name: str
    address: str
    city: str
    state: str
    pincode: str
    beds_count: int
    cashless_enabled: bool
    empanelled_at: date


class HospitalUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    beds_count: Optional[int] = None
    cashless_enabled: Optional[bool] = None
    status: Optional[HospitalStatus] = None
    empanelled_at: Optional[date] = None


class HospitalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    address: str
    city: str
    state: str
    pincode: str
    beds_count: int
    cashless_enabled: bool
    status: HospitalStatus
    empanelled_at: date
    created_at: datetime
    updated_at: datetime


class SpecialtyCreate(BaseModel):
    name: str


class SpecialtyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: datetime
