from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.briefing import BriefingCreate, BriefingGenerateResponse, BriefingRead
from app.services.briefing_service import (
    create_briefing,
    generate_briefing_report,
    get_briefing,
    get_briefing_html,
)

router = APIRouter(prefix="/briefings", tags=["briefings"])

DbDep = Annotated[Session, Depends(get_db)]


@router.post("", response_model=BriefingRead, status_code=status.HTTP_201_CREATED)
def create_briefing_endpoint(payload: BriefingCreate, db: DbDep) -> BriefingRead:
    briefing = create_briefing(db, payload)
    return BriefingRead.model_validate(briefing)


@router.get("/{briefing_id}", response_model=BriefingRead)
def get_briefing_endpoint(briefing_id: int, db: DbDep) -> BriefingRead:
    briefing = get_briefing(db, briefing_id)
    if briefing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Briefing not found")
    return BriefingRead.model_validate(briefing)


@router.post("/{briefing_id}/generate", response_model=BriefingGenerateResponse)
def generate_report_endpoint(briefing_id: int, db: DbDep) -> BriefingGenerateResponse:
    briefing = generate_briefing_report(db, briefing_id)
    if briefing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Briefing not found")
    return BriefingGenerateResponse(
        id=briefing.id,
        is_generated=briefing.is_generated,
        generated_at=briefing.generated_at,
    )


@router.get("/{briefing_id}/html")
def get_briefing_html_endpoint(briefing_id: int, db: DbDep) -> Response:
    result = get_briefing_html(db, briefing_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Briefing not found")

    html_content, is_generated = result
    if not is_generated or html_content is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Report has not been generated yet. POST to /briefings/{id}/generate first.",
        )

    return Response(content=html_content, media_type="text/html")
