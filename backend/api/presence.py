"""Heartbeat while a player is looking at a campaign."""

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from api.django_db import django_sync
from api.player_gate import writer
from apps.campaigns.overview_live import note_overview_changed
from apps.campaigns.presence import clear, mark

router = APIRouter()


class PresenceBody(BaseModel):
    playing: bool


@router.post(
    "/api/presence",
    status_code=204,
    response_model=None,
    summary="Avisar de que se está viendo una campaña",
    description="La portada cuenta un jugador mientras este latido sigue fresco.",
)
@django_sync
def post_presence(payload: PresenceBody, request: Request) -> JSONResponse | Response:
    user = writer(request)
    if isinstance(user, JSONResponse):
        return user
    changed = mark(int(user.pk)) if payload.playing else clear(int(user.pk))
    if changed:
        note_overview_changed()
    return Response(status_code=204)
