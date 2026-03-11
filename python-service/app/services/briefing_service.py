from datetime import datetime, timezone
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.briefing import Briefing, BriefingMetric, BriefingPoint
from app.schemas.briefing import BriefingCreate
from app.services.briefing_formatter import build_report_view_model

_TEMPLATE_DIR = Path(__file__).resolve().parents[1] / "templates"

_jinja_env = Environment(
    loader=FileSystemLoader(str(_TEMPLATE_DIR)),
    autoescape=select_autoescape(enabled_extensions=("html",), default_for_string=True),
)


def _load_briefing(db: Session, briefing_id: int) -> Briefing | None:
    """Load a briefing with all related points and metrics eagerly."""
    query = (
        select(Briefing)
        .where(Briefing.id == briefing_id)
        .options(
            selectinload(Briefing.points),
            selectinload(Briefing.metrics),
        )
    )
    return db.scalars(query).first()


def create_briefing(db: Session, payload: BriefingCreate) -> Briefing:
    briefing = Briefing(
        company_name=payload.companyName.strip(),
        ticker=payload.ticker,  # already normalised by validator
        sector=payload.sector.strip(),
        analyst_name=payload.analystName.strip(),
        summary=payload.summary.strip(),
        recommendation=payload.recommendation.strip(),
    )
    db.add(briefing)
    db.flush()  # get the briefing.id before inserting children

    for order, text in enumerate(payload.keyPoints):
        db.add(BriefingPoint(
            briefing_id=briefing.id,
            point_type="key_point",
            content=text,
            display_order=order,
        ))

    for order, text in enumerate(payload.risks):
        db.add(BriefingPoint(
            briefing_id=briefing.id,
            point_type="risk",
            content=text,
            display_order=order,
        ))

    if payload.metrics:
        for order, metric in enumerate(payload.metrics):
            db.add(BriefingMetric(
                briefing_id=briefing.id,
                name=metric.name.strip(),
                value=metric.value.strip(),
                display_order=order,
            ))

    db.commit()
    db.refresh(briefing)

    # Re-load with relationships for the response
    loaded = _load_briefing(db, briefing.id)
    assert loaded is not None
    return loaded


def get_briefing(db: Session, briefing_id: int) -> Briefing | None:
    return _load_briefing(db, briefing_id)


def generate_briefing_report(db: Session, briefing_id: int) -> Briefing | None:
    briefing = _load_briefing(db, briefing_id)
    if briefing is None:
        return None

    view_model = build_report_view_model(briefing)

    template = _jinja_env.get_template("report.html")
    html = template.render(report=view_model)

    briefing.html_content = html
    briefing.is_generated = True
    briefing.generated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(briefing)
    return briefing


def get_briefing_html(db: Session, briefing_id: int) -> tuple[str, bool] | None:
    """
    Returns (html_content, is_generated) or None if briefing not found.
    Callers check is_generated to decide whether to return 409.
    """
    query = select(Briefing.html_content, Briefing.is_generated).where(Briefing.id == briefing_id)
    row = db.execute(query).first()
    if row is None:
        return None
    return row.html_content, row.is_generated
