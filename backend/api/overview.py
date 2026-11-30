"""Public landing figures. No session and no campaign document."""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from api.django_db import django_sync
from apps.campaigns.overview import public_overview

router = APIRouter()


class OverviewBody(BaseModel):
    players: int = Field(ge=0)
    players_online: int = Field(ge=0)
    campaigns: int = Field(ge=0)
    campaigns_live: int = Field(ge=0)
    campaigns_preparing: int = Field(ge=0)
    campaigns_finished: int = Field(ge=0)
    maps: int = Field(ge=0)


@router.get(
    "/api/overview",
    response_model=OverviewBody,
    summary="Cifras públicas de la mesa",
    description=(
        "Recuentos de la portada. No pide sesión. "
        "Lee columnas y tablas, nunca el documento de una campaña."
    ),
)
@django_sync
def read_overview() -> OverviewBody:
    board = public_overview()
    return OverviewBody(
        players=board.players,
        players_online=board.players_online,
        campaigns=board.campaigns,
        campaigns_live=board.campaigns_live,
        campaigns_preparing=board.campaigns_preparing,
        campaigns_finished=board.campaigns_finished,
        maps=board.maps,
    )
