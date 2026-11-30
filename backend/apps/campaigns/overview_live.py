"""Push a fresh public snapshot to the landing.

Listeners are anonymous. A burst of writes shares one recount. With no
listener the cache is dropped and the next read counts again.
"""

from __future__ import annotations

import asyncio
import threading
from dataclasses import asdict

from django.db import close_old_connections

from apps.campaigns.overview import clear_overview_cache, public_overview
from apps.campaigns.presence import expire

_COALESCE_SECONDS = 0.2
_MAX_PER_ADDRESS = 2
_MAX_STREAMS = 64
_Queue = asyncio.Queue[dict[str, int]]


class OverviewFanout:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: list[tuple[str, _Queue]] = []
        self._loop: asyncio.AbstractEventLoop | None = None
        self._armed = False
        self._dirty = False
        self._sweeper: asyncio.Task[None] | None = None

    def subscribe(self, address: str) -> _Queue:
        queue: _Queue = asyncio.Queue(maxsize=8)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        with self._lock:
            if self._count(address) >= _MAX_PER_ADDRESS or len(self._subs) >= _MAX_STREAMS:
                raise RuntimeError("too_many_streams")
            self._subs.append((address, queue))
            if loop is not None:
                self._loop = loop
        if loop is not None:
            self._ensure_sweeper(loop)
        return queue

    def unsubscribe(self, address: str, queue: _Queue) -> None:
        with self._lock:
            self._subs = [item for item in self._subs if item[1] is not queue or item[0] != address]
            empty = not self._subs
            sweeper = self._sweeper if empty else None
            if empty:
                self._sweeper = None
        if sweeper is not None and not sweeper.done():
            sweeper.cancel()

    def kick(self) -> None:
        """Ask listeners for a new snapshot. Quiet when nobody is waiting."""
        with self._lock:
            if not self._subs:
                return
            self._dirty = True
            if self._armed:
                return
            self._armed = True
            loop = self._loop
        if loop is None or loop.is_closed():
            self._flush_sync()
            return
        try:
            loop.call_soon_threadsafe(self._arm, loop)
        except RuntimeError:
            self._flush_sync()

    def reset(self) -> None:
        with self._lock:
            self._subs = []
            sweeper = self._sweeper
            self._sweeper = None
            self._armed = False
            self._dirty = False
            self._loop = None
        if sweeper is not None and not sweeper.done():
            sweeper.cancel()

    def _count(self, address: str) -> int:
        return sum(1 for item, _queue in self._subs if item == address)

    def _ensure_sweeper(self, loop: asyncio.AbstractEventLoop) -> None:
        with self._lock:
            if self._sweeper is not None and not self._sweeper.done():
                return
            self._sweeper = loop.create_task(self._sweep())

    async def _sweep(self) -> None:
        try:
            while True:
                await asyncio.sleep(5)
                with self._lock:
                    if not self._subs:
                        return
                if expire():
                    note_overview_changed()
        finally:
            with self._lock:
                if self._sweeper is asyncio.current_task():
                    self._sweeper = None

    def _arm(self, loop: asyncio.AbstractEventLoop) -> None:
        loop.call_later(_COALESCE_SECONDS, self._schedule_flush)

    def _schedule_flush(self) -> None:
        asyncio.get_running_loop().create_task(self._flush())

    async def _flush(self) -> None:
        payload = await asyncio.to_thread(self._snapshot_detached)
        self._deliver(payload)

    def _flush_sync(self) -> None:
        self._deliver(self._snapshot())

    def _snapshot_detached(self) -> dict[str, int]:
        # This runs on a worker thread. Close that thread's connection
        # without touching the request that asked for the recount.
        close_old_connections()
        try:
            return self._snapshot()
        finally:
            close_old_connections()

    def _snapshot(self) -> dict[str, int]:
        with self._lock:
            self._armed = False
            self._dirty = False
        clear_overview_cache()
        board = public_overview()
        with self._lock:
            again = self._dirty
        if again:
            self.kick()
        return {key: value for key, value in asdict(board).items() if isinstance(value, int)}

    def _deliver(self, payload: dict[str, int]) -> None:
        with self._lock:
            queues = [queue for _address, queue in self._subs]
        for queue in queues:
            _offer(queue, payload)


def _offer(queue: _Queue, payload: dict[str, int]) -> None:
    try:
        queue.put_nowait(payload)
        return
    except asyncio.QueueFull:
        pass
    try:
        while True:
            queue.get_nowait()
    except asyncio.QueueEmpty:
        pass
    try:
        queue.put_nowait(payload)
    except asyncio.QueueFull:
        pass


fanout = OverviewFanout()


def note_overview_changed() -> None:
    """The public figures may have changed. Listeners get one shared recount."""
    clear_overview_cache()
    fanout.kick()
