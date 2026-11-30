"""Public figures for the landing.

The read uses columns and tables. It does not open a campaign document, and it
does not publish the in-process counters in ``telemetry``.
"""

import threading
import time
from dataclasses import dataclass
from datetime import datetime

from django.db.models import Count
from django.utils import timezone

from apps.accounts.models import User
from apps.campaigns.errors import PREPARED_PHASES, RUNNING_PHASES
from apps.campaigns.models import Campaign, CampaignMap
from apps.campaigns.presence import playing_count

# A landing paint should not recount the tables. Half a minute is enough.
_TTL_SECONDS = 30.0


@dataclass(frozen=True)
class Overview:
    players: int
    playing: int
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

    A public caller shares one count. The lock stays held while the tables
    are read, so a burst cannot start a second scan before the snapshot exists.
    """
    if now is not None:
        return _count(now)
    with _lock:
        fresh = _fresh()
        if fresh is not None:
            return fresh
        counted = _count(timezone.now())
        _store(counted)
        return counted


def _fresh() -> Overview | None:
    if _board is None:
        return None
    if time.monotonic() - _cached_at >= _TTL_SECONDS:
        return None
    return _board


def _store(counted: Overview) -> None:
    # Caller holds ``_lock``. The snapshot and its clock move together.
    global _board, _cached_at
    _board = counted
    _cached_at = time.monotonic()


def _count(now: datetime) -> Overview:
    del now
    phases = _phases()
    return Overview(
        players=User.objects.filter(is_active=True, email_verified_at__isnull=False).count(),
        playing=playing_count(),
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
        if isinstance(phase, str) and isinstance(total, int) and not isinstance(total, bool):
            found[phase] = total
    return found


def _total(phases: dict[str, int], names: tuple[str, ...]) -> int:
    return sum(phases.get(name, 0) for name in names)
