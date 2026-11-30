"""Public landing figures. No session and no campaign document."""

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import asdict
from typing import Any

from asgiref.sync import sync_to_async
from django.db import close_old_connections
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from api.client_address import client_address
from api.django_db import django_sync
from apps.campaigns.overview import Overview, public_overview
from apps.campaigns.overview_live import fanout

router = APIRouter()

_TOO_MANY = "Demasiadas conexiones en vivo. Cierra otras pestañas."
_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


class OverviewBody(BaseModel):
    players: int = Field(ge=0)
    playing: int = Field(ge=0)
    campaigns: int = Field(ge=0)
    campaigns_live: int = Field(ge=0)
    campaigns_preparing: int = Field(ge=0)
    campaigns_finished: int = Field(ge=0)
    maps: int = Field(ge=0)


def _body(board: Overview) -> OverviewBody:
    return OverviewBody(
        players=board.players,
        playing=board.playing,
        campaigns=board.campaigns,
        campaigns_live=board.campaigns_live,
        campaigns_preparing=board.campaigns_preparing,
        campaigns_finished=board.campaigns_finished,
        maps=board.maps,
    )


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
    return _body(public_overview())


@router.get(
    "/api/overview/stream",
    response_model=None,
    summary="Cifras públicas en vivo",
    description="El mismo cuerpo que la lectura, empujado cuando cambia.",
)
async def stream_overview(request: Request) -> JSONResponse | StreamingResponse:
    address = client_address(request.scope)
    try:
        queue = fanout.subscribe(address)
    except RuntimeError:
        return JSONResponse(
            status_code=429,
            content={"errors": {"form": [_TOO_MANY]}},
        )

    async def events() -> AsyncIterator[str]:
        try:
            board = await sync_to_async(_read_overview, thread_sensitive=True)()
            yield _frame(asdict(board))
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=15)
                except TimeoutError:
                    yield ": ping\n\n"
                    continue
                yield _frame(payload)
        finally:
            fanout.unsubscribe(address, queue)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers=_HEADERS,
    )


def _read_overview() -> Overview:
    close_old_connections()
    try:
        return public_overview()
    finally:
        close_old_connections()


def _frame(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, separators=(',', ':'))}\n\n"
