"""Public figures for the landing.

The read uses columns and tables. It does not open a campaign document, and it
does not publish the in-process counters in ``telemetry``.
"""

import threading
import time
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import Count
from django.utils import timezone

from apps.accounts.models import PlayerSession, User
from apps.campaigns.errors import PREPARED_PHASES, RUNNING_PHASES
from apps.campaigns.models import Campaign, CampaignMap

# A landing paint should not recount the tables. Half a minute is enough.
_TTL_SECONDS = 30.0


@dataclass(frozen=True)
class Overview:
    players: int
    players_online: int
    campaigns: int
    campaigns_live: int
    campaigns_preparing: int
    campaigns_finished: int
    maps: int


_lock = threading.Lock()
_board: Overview | None = None
_cached_at = 0.0


def clear_overview_cache() -> None:
    global _board, _cached_at
    with _lock:
        _board = None
        _cached_at = 0.0


def public_overview(now: datetime | None = None) -> Overview:
    """Return the landing figures.

    Passing ``now`` reads that instant and leaves the cache alone, so a test
    can pin the session deadline without serving a stale snapshot.
    """
    global _board, _cached_at
    if now is None:
        with _lock:
            fresh = _fresh()
        if fresh is not None:
            return fresh
    moment = timezone.now() if now is None else now
    counted = _count(moment)
    if now is None:
        with _lock:
            _board = counted
            _cached_at = time.monotonic()
    return counted


def _fresh() -> Overview | None:
    if _board is None:
        return None
    if time.monotonic() - _cached_at >= _TTL_SECONDS:
        return None
    return _board


def _count(now: datetime) -> Overview:
    phases = _phases()
    idle_cutoff = now - timedelta(seconds=settings.SESSION_IDLE_SECONDS)
    online = (
        PlayerSession.objects.filter(
            expires_at__gt=now,
            last_seen_at__gt=idle_cutoff,
            user__is_active=True,
            user__email_verified_at__isnull=False,
        )
        .values("user_id")
        .distinct()
        .count()
    )
    return Overview(
        players=User.objects.filter(is_active=True, email_verified_at__isnull=False).count(),
        players_online=online,
        campaigns=sum(phases.values()),
        campaigns_live=_total(phases, RUNNING_PHASES),
        campaigns_preparing=_total(phases, PREPARED_PHASES),
        campaigns_finished=phases.get("finished", 0),
        maps=CampaignMap.objects.count(),
    )


def _phases() -> dict[str, int]:
    found: dict[str, int] = {}
    rows = Campaign.objects.values("phase").annotate(total=Count("pk"))
    for row in rows:
        phase = row["phase"]
        total = row["total"]
        if isinstance(phase, str) and isinstance(total, int):
            found[phase] = total
    return found


def _total(phases: dict[str, int], names: tuple[str, ...]) -> int:
    return sum(phases.get(name, 0) for name in names)
