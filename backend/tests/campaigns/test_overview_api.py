"""The landing counts columns and live sessions, and never opens a document."""

import time
from datetime import date, datetime, timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from fastapi.testclient import TestClient

from apps.accounts.models import PlayerSession, User
from apps.accounts.sessions import open_session
from apps.campaigns.models import Campaign, CampaignMap
from apps.campaigns.overview import Overview, clear_overview_cache, public_overview
from apps.campaigns.records import create_campaign
from config.asgi import application

PASSWORD = "una-clave-larga"
RULES = {
    "seats": 2,
    "armies": 1,
    "movement": 1,
    "map_size": 19,
    "visibility": "full",
    "victory": "armies",
    "hold_turns": 3,
    "placement": "app",
    "order_days": 7,
    "battle_days": 7,
    "missed_turns": 2,
}


@pytest.fixture(autouse=True)
def _fresh_overview():
    clear_overview_cache()
    yield
    clear_overview_cache()


def _player(email: str, alias: str, *, verified: bool = True) -> User:
    user = User.objects.create_user(
        email,
        PASSWORD,
        alias=alias,
        birth_date=date(1990, 1, 1),
        sex="woman",
    )
    if verified:
        user.email_verified_at = timezone.now()
        user.save(update_fields=["email_verified_at"])
    return user


def _set_phase(campaign: Campaign, phase: str) -> None:
    document = campaign.state
    assert isinstance(document, dict)
    campaign.state = {**document, "phase": phase}
    campaign.save()
    campaign.refresh_from_db()
    assert campaign.phase == phase


def _stamp(session: PlayerSession, *, seen: datetime, expires: datetime) -> None:
    session.last_seen_at = seen
    session.expires_at = expires
    session.save(update_fields=["last_seen_at", "expires_at"])


def _world() -> datetime:
    owner = _player("overview-owner@example.com", "mesa_owner")
    recent = _player("overview-recent@example.com", "mesa_recent")
    quiet = _player("overview-quiet@example.com", "mesa_quiet")
    gone = _player("overview-gone@example.com", "mesa_gone")
    _player("overview-fresh@example.com", "mesa_fresh", verified=False)
    closed = _player("overview-closed@example.com", "mesa_closed")

    open_session(owner)
    open_session(owner)
    open_session(recent)
    open_session(quiet)
    open_session(gone)
    open_session(closed)
    closed.is_active = False
    closed.save()

    recruiting, _game = create_campaign(owner, "Recluta", RULES)
    orders, _game = create_campaign(owner, "Ordenes", RULES)
    battles, _game = create_campaign(owner, "Batallas", RULES)
    finished, _game = create_campaign(owner, "Cierre", RULES)
    placing, _game = create_campaign(owner, "Colocacion", RULES)
    preparing, _game = create_campaign(owner, "Caminos", RULES)
    _set_phase(orders, "orders")
    _set_phase(battles, "battles")
    _set_phase(finished, "finished")
    _set_phase(placing, "placing")
    _set_phase(preparing, "preparing")
    assert recruiting.phase == "recruiting"
    draft = Campaign.objects.create(name="Borrador", created_by=owner)
    assert draft.phase == "setup"
    CampaignMap.objects.create(owner=owner, name="Valle", size=19, document={})

    moment = timezone.now()
    later = moment + timedelta(days=1)
    for session in PlayerSession.objects.filter(user=owner):
        _stamp(session, seen=moment, expires=later)
    _stamp(
        PlayerSession.objects.get(user=recent),
        seen=moment - timedelta(seconds=119),
        expires=later,
    )
    _stamp(
        PlayerSession.objects.get(user=quiet),
        seen=moment - timedelta(seconds=120),
        expires=later,
    )
    _stamp(
        PlayerSession.objects.get(user=gone),
        seen=moment,
        expires=moment - timedelta(seconds=1),
    )
    assert PlayerSession.objects.filter(user=owner).count() == 2
    assert not PlayerSession.objects.filter(user=closed).exists()
    return moment


@pytest.mark.django_db
def test_public_overview_counts_live_sessions_and_phases(settings) -> None:
    settings.SESSION_IDLE_SECONDS = 120
    moment = _world()

    assert public_overview(now=moment) == Overview(
        players=4,
        players_online=2,
        campaigns=7,
        campaigns_live=2,
        campaigns_preparing=3,
        campaigns_finished=1,
        maps=1,
    )


@pytest.mark.django_db
def test_public_overview_drops_a_snapshot_after_half_a_minute(monkeypatch) -> None:
    _player("overview-cache@example.com", "mesa_cache")
    first = public_overview()
    _player("overview-later@example.com", "mesa_later")
    assert public_overview().players == first.players

    started = time.monotonic()
    monkeypatch.setattr("apps.campaigns.overview.time.monotonic", lambda: started + 31)
    assert public_overview().players == first.players + 1


@pytest.mark.django_db
def test_public_overview_does_not_read_the_document(settings) -> None:
    settings.SESSION_IDLE_SECONDS = 120
    moment = _world()

    with CaptureQueriesContext(connection) as captured:
        public_overview(now=moment)

    sql = "\n".join(query["sql"] for query in captured.captured_queries)
    assert '"state"' not in sql
    assert "phase" in sql


@pytest.mark.django_db(transaction=True)
def test_overview_route_is_public_and_keeps_a_short_snapshot() -> None:
    _player("overview-ada@example.com", "mesa_ada")
    _player("overview-pending@example.com", "mesa_wait", verified=False)

    with TestClient(application, base_url="https://testserver") as client:
        first = client.get("/api/overview")
        assert first.status_code == 200, first.text
        assert first.headers["cache-control"] == "no-store"
        body = first.json()
        assert set(body) == {
            "players",
            "players_online",
            "campaigns",
            "campaigns_live",
            "campaigns_preparing",
            "campaigns_finished",
            "maps",
        }
        assert body == {
            "players": 1,
            "players_online": 0,
            "campaigns": 0,
            "campaigns_live": 0,
            "campaigns_preparing": 0,
            "campaigns_finished": 0,
            "maps": 0,
        }
        assert "example.com" not in first.text

        _player("overview-boa@example.com", "mesa_boa")
        second = client.get("/api/overview")
        assert second.json()["players"] == 1

        clear_overview_cache()
        third = client.get("/api/overview")
        assert third.json()["players"] == 2
