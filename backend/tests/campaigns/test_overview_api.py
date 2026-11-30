"""The landing counts columns and live sessions, and never opens a document."""

import threading
from datetime import date, datetime, timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from fastapi.testclient import TestClient

from api.player_session import CSRF_COOKIE, CSRF_HEADER
from apps.accounts.models import PlayerSession, User
from apps.accounts.sessions import open_session
from apps.accounts.throttle import clear_login_limits
from apps.campaigns.models import Campaign, CampaignMap
from apps.campaigns.overview import Overview, clear_overview_cache, public_overview
from apps.campaigns.overview_live import fanout, note_overview_changed
from apps.campaigns.presence import clear as leave_campaign
from apps.campaigns.presence import clear_presence, mark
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
    clear_presence()
    fanout.reset()
    yield
    fanout.reset()
    clear_presence()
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
        playing=0,
        campaigns=7,
        campaigns_live=2,
        campaigns_preparing=3,
        campaigns_finished=1,
        maps=1,
    )


def test_overlapping_callers_share_one_count(monkeypatch) -> None:
    started = threading.Event()
    release = threading.Event()
    calls: list[int] = []

    def slow(now: datetime) -> Overview:
        del now
        calls.append(1)
        started.set()
        assert release.wait(2)
        return Overview(1, 0, 0, 0, 0, 0, 0)

    monkeypatch.setattr("apps.campaigns.overview._count", slow)
    found: list[Overview] = []

    def caller() -> None:
        found.append(public_overview())

    first = threading.Thread(target=caller)
    second = threading.Thread(target=caller)
    first.start()
    try:
        assert started.wait(2)
        second.start()
        release.set()
        first.join(2)
        second.join(2)
    finally:
        release.set()
        first.join(2)
        second.join(2)

    assert not first.is_alive()
    assert not second.is_alive()
    assert calls == [1]
    assert found == [Overview(1, 0, 0, 0, 0, 0, 0), Overview(1, 0, 0, 0, 0, 0, 0)]


@pytest.mark.django_db
def test_a_new_player_shows_on_the_next_read() -> None:
    _player("overview-cache@example.com", "mesa_cache")
    clear_overview_cache()
    first = public_overview()
    _player("overview-later@example.com", "mesa_later")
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
def test_overview_route_is_public_and_shows_a_new_player() -> None:
    _player("overview-ada@example.com", "mesa_ada")
    _player("overview-pending@example.com", "mesa_wait", verified=False)

    with TestClient(application, base_url="https://testserver") as client:
        first = client.get("/api/overview")
        assert first.status_code == 200, first.text
        assert first.headers["cache-control"] == "no-store"
        body = first.json()
        assert set(body) == {
            "players",
            "playing",
            "campaigns",
            "campaigns_live",
            "campaigns_preparing",
            "campaigns_finished",
            "maps",
        }
        assert body == {
            "players": 1,
            "playing": 0,
            "campaigns": 0,
            "campaigns_live": 0,
            "campaigns_preparing": 0,
            "campaigns_finished": 0,
            "maps": 0,
        }
        assert "example.com" not in first.text

        _player("overview-boa@example.com", "mesa_boa")
        second = client.get("/api/overview")
        assert second.json()["players"] == 2


@pytest.mark.django_db
def test_playing_is_who_is_looking_and_a_repeat_does_not_add_another() -> None:
    assert mark(41) is True
    assert mark(41) is False
    assert mark(42) is True
    assert public_overview().playing == 2
    assert leave_campaign(41) is True
    clear_overview_cache()
    assert public_overview().playing == 1
    assert leave_campaign(41) is False


@pytest.mark.django_db
def test_a_missed_heartbeat_stops_counting(monkeypatch) -> None:
    moment = {"now": 1_000.0}
    monkeypatch.setattr("apps.campaigns.presence._clock", lambda: moment["now"])
    assert mark(7) is True
    moment["now"] = 1_000.0 + 26
    clear_overview_cache()
    assert public_overview().playing == 0


@pytest.mark.django_db
def test_looking_pushes_a_new_snapshot_to_the_landing() -> None:
    queue = fanout.subscribe("203.0.113.9")
    try:
        assert mark(41) is True
        note_overview_changed()
        assert queue.get_nowait()["playing"] == 1
        assert mark(41) is False
        assert queue.empty()
    finally:
        fanout.unsubscribe("203.0.113.9", queue)


@pytest.mark.django_db(transaction=True)
def test_presence_requires_a_session_and_drops_when_the_player_leaves() -> None:
    clear_login_limits()
    user = _player("overview-play@example.com", "mesa_play")
    with TestClient(application, base_url="https://testserver") as client:
        denied = client.post(
            "/api/presence",
            json={"playing": True},
            headers={"origin": "http://testserver"},
        )
        assert denied.status_code == 401

        logged = client.post(
            "/api/session",
            json={"email": user.email, "password": PASSWORD},
            headers={"origin": "http://testserver"},
        )
        assert logged.status_code == 200, logged.text
        token = client.cookies.get(CSRF_COOKIE)
        headers = {"origin": "http://testserver", CSRF_HEADER: token or ""}
        started = client.post("/api/presence", json={"playing": True}, headers=headers)
        assert started.status_code == 204, started.text
        assert public_overview().playing == 1
        again = client.post("/api/presence", json={"playing": True}, headers=headers)
        assert again.status_code == 204, again.text
        assert public_overview().playing == 1
        stopped = client.post("/api/presence", json={"playing": False}, headers=headers)
        assert stopped.status_code == 204, stopped.text
        clear_overview_cache()
        assert public_overview().playing == 0


@pytest.mark.django_db(transaction=True)
def test_overview_stream_opens_with_a_snapshot_and_caps_one_address() -> None:
    fanout.subscribe("testclient")
    fanout.subscribe("testclient")
    with TestClient(application, base_url="https://testserver") as client:
        denied = client.get("/api/overview/stream")
        assert denied.status_code == 429
    fanout.reset()

    with TestClient(application, base_url="https://testserver") as client:
        with client.stream("GET", "/api/overview/stream") as response:
            assert response.status_code == 200, response.text
            assert "text/event-stream" in response.headers["content-type"]
            line = next(response.iter_lines())
            assert line.startswith("data: ")
            assert '"playing"' in line
