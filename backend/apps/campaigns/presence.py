"""Who is looking at a campaign right now.

One cache entry holds every fresh mark. Redis shares it across workers; the
local cache is enough for a single process. The landing receives only the count.
"""

import time
from collections.abc import Callable

from django.core.cache import cache
from django.utils import timezone

# A hidden or crashed tab stops counting once this passes without a heartbeat.
TTL_SECONDS = 25
_KEY = "hexcampaign:playing"
_LOCK = "hexcampaign:playing-lock"


def _clock() -> float:
    return timezone.now().timestamp()


def clear_presence() -> None:
    cache.delete(_KEY)
    cache.delete(_LOCK)


def mark(user_id: int) -> bool:
    """Refresh one player's mark. True when the live set changes."""
    key = str(user_id)

    def change(current: dict[str, float], moment: float) -> tuple[bool, dict[str, float]]:
        before = _alive(current, moment)
        nxt = dict(before)
        nxt[key] = moment + TTL_SECONDS
        return set(nxt) != set(before), nxt

    return _mutate(change)


def clear(user_id: int) -> bool:
    """Drop one player. True when they were part of the live set."""
    key = str(user_id)

    def change(current: dict[str, float], moment: float) -> tuple[bool, dict[str, float]]:
        before = _alive(current, moment)
        nxt = {item: expiry for item, expiry in before.items() if item != key}
        return set(nxt) != set(before), nxt

    return _mutate(change)


def expire() -> bool:
    """Drop marks that missed the heartbeat. True when the live set shrinks."""

    def change(current: dict[str, float], moment: float) -> tuple[bool, dict[str, float]]:
        before = _alive(current, moment)
        return set(before) != set(current), before

    return _mutate(change)


def playing_count() -> int:
    expire()
    return len(_alive(_stored(cache.get(_KEY)), _clock()))


def _alive(current: dict[str, float], moment: float) -> dict[str, float]:
    return {key: expiry for key, expiry in current.items() if expiry > moment}


def _stored(raw: object) -> dict[str, float]:
    if not isinstance(raw, dict):
        return {}
    found: dict[str, float] = {}
    for key, value in raw.items():
        if isinstance(key, str) and key.isdigit() and isinstance(value, int | float):
            if isinstance(value, bool):
                continue
            found[key] = float(value)
    return found


def _mutate(
    change: Callable[[dict[str, float], float], tuple[bool, dict[str, float]]],
) -> bool:
    for _ in range(10):
        if not cache.add(_LOCK, 1, timeout=2):
            time.sleep(0.005)
            continue
        try:
            moment = _clock()
            changed, nxt = change(_stored(cache.get(_KEY)), moment)
            if nxt:
                cache.set(_KEY, nxt, timeout=TTL_SECONDS + 30)
            else:
                cache.delete(_KEY)
            return changed
        finally:
            cache.delete(_LOCK)
    return False
