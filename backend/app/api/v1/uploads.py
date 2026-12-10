"""Upload route for KYC documents and e-PoD photos (API_CONTRACTS.md section A2)."""

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel

from app.core.security import require_roles
from app.db.base import UserRole
from app.models.user import User
from app.services.uploads import UploadPurpose, store_uploaded_file

router = APIRouter(tags=["Uploads"])


class UploadResponse(BaseModel):
    """Upload response returning URL to pass as doc_url or pod_photo_url."""

    url: str


@router.post("/uploads", response_model=UploadResponse)
async def upload_file(
    purpose: UploadPurpose = Form(...),
    file: UploadFile = File(...),
    _: User = Depends(require_roles(UserRole.DRIVER, UserRole.ADMIN)),
) -> UploadResponse:
    """Upload a KYC document or e-PoD photo (max 5 MB, JPEG/PNG/PDF)."""
    url = await store_uploaded_file(file, purpose)
    return UploadResponse(url=url)
