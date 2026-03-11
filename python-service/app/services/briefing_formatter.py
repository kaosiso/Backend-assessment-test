from datetime import datetime, timezone
from dataclasses import dataclass

from app.models.briefing import Briefing


@dataclass
class MetricViewModel:
    name: str
    value: str


@dataclass
class ReportViewModel:
    title: str
    company_name: str
    ticker: str
    sector: str
    analyst_name: str
    summary: str
    recommendation: str
    key_points: list[str]
    risks: list[str]
    metrics: list[MetricViewModel] | None
    generated_at: str


def build_report_view_model(briefing: Briefing) -> ReportViewModel:
    """
    Transform a Briefing ORM object into a display-ready ReportViewModel.
    This layer owns all formatting decisions so the template stays logic-free.
    """
    title = f"{briefing.company_name} ({briefing.ticker}) — Briefing Report"

    # Sort points by display_order, then split by type
    sorted_points = sorted(briefing.points, key=lambda p: p.display_order)
    key_points = [p.content for p in sorted_points if p.point_type == "key_point"]
    risks = [p.content for p in sorted_points if p.point_type == "risk"]

    # Sort metrics by display_order and title-case the names
    metrics: list[MetricViewModel] | None = None
    if briefing.metrics and len(briefing.metrics) > 0:
        sorted_metrics = sorted(briefing.metrics, key=lambda m: m.display_order)
        metrics = [
            MetricViewModel(name=m.name.title(), value=m.value)
            for m in sorted_metrics
        ]

    generated_at = datetime.now(timezone.utc).strftime("%d %B %Y %H:%M UTC")

    return ReportViewModel(
        title=title,
        company_name=briefing.company_name,
        ticker=briefing.ticker,
        sector=briefing.sector,
        analyst_name=briefing.analyst_name,
        summary=briefing.summary,
        recommendation=briefing.recommendation,
        key_points=key_points,
        risks=risks,
        metrics=metrics,
        generated_at=generated_at,
    )
