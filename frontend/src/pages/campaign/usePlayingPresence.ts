import { useEffect } from "react"

import { csrfHeaders } from "../../api/http"

const PRESENCE = "/api/presence"
const BEAT_MS = 10_000

function send(playing: boolean) {
  void fetch(PRESENCE, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    keepalive: true,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...csrfHeaders(),
    },
    body: JSON.stringify({ playing }),
  }).catch(() => undefined)
}

/** Tell the landing this player is looking at a campaign, then stop when they leave. */
export function usePlayingPresence() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === "visible") {
        send(true)
      }
    }
    const onVisibility = () => {
      send(document.visibilityState === "visible")
    }
    const onHide = () => {
      send(false)
    }

    beat()
    const timer = window.setInterval(beat, BEAT_MS)
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("pagehide", onHide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pagehide", onHide)
      send(false)
    }
  }, [])
}
