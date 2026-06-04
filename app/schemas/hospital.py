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


class HospitalExtraction(BaseModel):
    """Fields pulled out of an uploaded document by OCR + Groq.

    Every field is Optional: OCR rarely captures a complete record, so the
    frontend confirmation card lets the user fill in whatever is missing before
    the hospital is actually created. ``empanelled_at`` is kept as a plain string
    (not ``date``) so a partial or malformed date from OCR doesn't fail
    validation — the card normalises it before the create call.
    """

    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    beds_count: Optional[int] = None
    cashless_enabled: Optional[bool] = None
    empanelled_at: Optional[str] = None


class DocumentParseResponse(BaseModel):
    extraction: HospitalExtraction
    source: str  # how the text was obtained: pdf-text | pdf-ocr | image-ocr
    text_chars: int  # length of extracted text, for transparency/debugging


class BulkHospitalUpdate(BaseModel):
    hospital_ids: list[uuid.UUID]
    beds_count: Optional[int] = None
    cashless_enabled: Optional[bool] = None
    status: Optional[HospitalStatus] = None


class SpecialtyCreate(BaseModel):
    name: str


class SpecialtyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: datetime


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    hospital_id: Optional[uuid.UUID]
    action: str
    changed_by: str
    note: Optional[str]
    created_at: datetime
