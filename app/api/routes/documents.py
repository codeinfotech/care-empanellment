"""Document parsing: OCR an uploaded file, then structure it with Groq.

Pipeline
--------
1. Local, free text extraction (no cloud round-trip for this step):
   - images (.jpg/.jpeg/.png) → Tesseract OCR
   - PDFs → pdfplumber first (digital PDFs have an embedded text layer);
     if that yields nothing (a scanned PDF), rasterise pages with pypdfium2
     (bundled binary, no system dependency) and OCR each page with Tesseract.
2. Hand the raw text — however messy — to Groq, which maps it into the
   HospitalExtraction schema via a single *forced* function call. Function
   calling is far more reliable than json_schema on llama-3.3-70b.

We invoke the `tesseract` binary directly and pipe the image in via stdin
(`tesseract stdin stdout`) rather than going through pytesseract. pytesseract
hands tesseract an absolute temp-file path, and some Leptonica builds (including
the brew one on this machine) fail to open absolute paths — stdin sidesteps that
entirely and also avoids touching disk.

System requirement: Tesseract must be on the PATH (the only non-pip dep).
    brew install tesseract
"""

import asyncio
import io
import json
import os
import subprocess

import pdfplumber
import pypdfium2 as pdfium
from fastapi import APIRouter, Depends, HTTPException, UploadFile

from app.core.groq_client import groq_chat_completion, keys_configured
from app.core.security import get_current_user
from app.schemas.hospital import DocumentParseResponse, HospitalExtraction

router = APIRouter(tags=["documents"])

_IMAGE_EXTS = {".jpg", ".jpeg", ".png"}
_MAX_BYTES = 10 * 1024 * 1024  # 10 MB — guards against giant uploads
_MAX_PAGES = 15  # cap OCR work so a huge scan can't tie up a worker
_OCR_SCALE = 2.78  # pypdfium2 render scale ≈ 200 dpi, a good target for Tesseract

# Single tool the model is forced to call. Its parameters mirror
# HospitalExtraction; everything is optional so the model can leave a field
# null rather than hallucinating a value.
_EXTRACT_TOOL = {
    "type": "function",
    "function": {
        "name": "extract_hospital",
        "description": (
            "Map the document text into structured hospital empanelment fields. "
            "Leave a field null if it is not clearly present in the text. "
            "Never invent or guess values."
        ),
        # Every field is nullable ("type": [..., "null"]). OCR'd documents are
        # routinely missing fields, and we want the model to return null for
        # those rather than inventing a value. Groq enforces this tool schema
        # strictly, so a plain {"type": "string"} would 400 on a null — the
        # explicit "null" union is what lets partial documents through.
        "parameters": {
            "type": "object",
            "properties": {
                "name": {"type": ["string", "null"], "description": "Hospital name"},
                "address": {"type": ["string", "null"], "description": "Street address"},
                "city": {"type": ["string", "null"]},
                "state": {"type": ["string", "null"]},
                "pincode": {"type": ["string", "null"], "description": "6-digit postal code"},
                "beds_count": {"type": ["integer", "null"], "description": "Total number of beds"},
                "cashless_enabled": {
                    "type": ["boolean", "null"],
                    "description": "Whether cashless treatment is supported",
                },
                "empanelled_at": {
                    "type": ["string", "null"],
                    "description": "Empanelment date in YYYY-MM-DD format",
                },
            },
            "required": [],
        },
    },
}

_SYSTEM_PROMPT = (
    "You are an advanced data-cleaning parser for hospital empanelment documents. "
    "The text you receive comes from OCR and may contain typos, broken line breaks, "
    "and noise. Extract the hospital's details and call extract_hospital with them. "
    "Correct obvious OCR errors, but do not fabricate any field that isn't present."
)


def _run_tesseract(image_bytes: bytes) -> str:
    """OCR a single image by piping its bytes to `tesseract stdin stdout`."""
    try:
        proc = subprocess.run(
            ["tesseract", "stdin", "stdout"],
            input=image_bytes,
            capture_output=True,
        )
    except FileNotFoundError:
        raise HTTPException(
            status_code=500,
            detail="Tesseract is not installed. Run: brew install tesseract",
        )
    if proc.returncode != 0:
        detail = proc.stderr.decode(errors="replace").strip()[:200]
        raise HTTPException(status_code=500, detail=f"OCR failed: {detail}")
    return proc.stdout.decode(errors="replace")


def _extract_pdf(data: bytes) -> tuple[str, str]:
    """Return (text, source). Tries the embedded text layer, then OCR fallback."""
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        pages = pdf.pages[:_MAX_PAGES]
        text = "\n".join((page.extract_text() or "") for page in pages)

    if text.strip():
        return text, "pdf-text"

    # No embedded text → scanned PDF. Rasterise each page with pypdfium2 and OCR it.
    pdf = pdfium.PdfDocument(data)
    try:
        page_count = min(len(pdf), _MAX_PAGES)
        ocr_pages = []
        for i in range(page_count):
            image = pdf[i].render(scale=_OCR_SCALE).to_pil()
            buf = io.BytesIO()
            image.save(buf, format="PNG")
            ocr_pages.append(_run_tesseract(buf.getvalue()))
    finally:
        pdf.close()
    return "\n".join(ocr_pages), "pdf-ocr"


def _extract_text(filename: str, data: bytes) -> tuple[str, str]:
    """Dispatch on file extension. Returns (text, source)."""
    ext = os.path.splitext(filename)[1].lower()
    if ext in _IMAGE_EXTS:
        # The uploaded bytes are already a valid image — pipe them straight in.
        return _run_tesseract(data), "image-ocr"
    if ext == ".pdf":
        return _extract_pdf(data)

    raise HTTPException(
        status_code=400,
        detail=f"Unsupported file type '{ext}'. Upload a .pdf, .jpg, .jpeg, or .png.",
    )


@router.post("/parse", response_model=DocumentParseResponse)
async def parse_document(
    file: UploadFile,
    _=Depends(get_current_user),
) -> DocumentParseResponse:
    if not keys_configured():
        raise HTTPException(status_code=500, detail="GROQ_API_KEYS not set")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > _MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max size is {_MAX_BYTES // (1024 * 1024)} MB.",
        )

    # OCR + PDF parsing is blocking CPU/subprocess work — keep it off the loop.
    text, source = await asyncio.to_thread(_extract_text, file.filename or "", data)
    if not text.strip():
        raise HTTPException(
            status_code=422,
            detail="No readable text found in the document.",
        )

    body = {
        "model": "llama-3.3-70b-versatile",
        "max_tokens": 1000,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": text},
        ],
        "tools": [_EXTRACT_TOOL],
        "tool_choice": {"type": "function", "function": {"name": "extract_hospital"}},
    }

    # On the free tier the 70b model hits its daily token cap; fall back to the
    # lighter 8b model (separate, larger quota) so uploads keep working.
    result = await groq_chat_completion(body, fallback_model="llama-3.1-8b-instant")

    try:
        tool_calls = result["choices"][0]["message"]["tool_calls"]
        arguments = tool_calls[0]["function"]["arguments"]
        extraction = HospitalExtraction.model_validate(json.loads(arguments))
    except (KeyError, IndexError, TypeError, json.JSONDecodeError):
        raise HTTPException(
            status_code=502,
            detail="Could not extract structured data from the document.",
        )

    return DocumentParseResponse(
        extraction=extraction,
        source=source,
        text_chars=len(text),
    )
