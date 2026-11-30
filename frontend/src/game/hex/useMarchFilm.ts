import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { CampaignDetail, CampaignHex } from "../../api"
import { exitCostOf, spotKey, type Spot } from "./orders"

/** Milliseconds spent paying one movement point. A harder exit takes longer. */
export const HOP_MS = 440

const filmHolds = new Set<string>()
const filmListeners = new Set<() => void>()

export type MarchPath = { id: string; spots: Spot[]; costs: number[]; run: number }

type Reel = {
  signature: string
  paths: MarchPath[]
  duration: number
  run: number
  picture: CampaignDetail
  moves: CampaignDetail["playback"]["moves"]
}

export function battleFilmHeld(campaignId: string): boolean {
  return filmHolds.has(campaignId)
}

export function subscribeBattleFilm(listener: () => void): () => void {
  filmListeners.add(listener)
  return () => {
    filmListeners.delete(listener)
  }
}

export function setBattleFilm(campaignId: string, playing: boolean): void {
  const held = filmHolds.has(campaignId)
  if (playing) filmHolds.add(campaignId)
  else filmHolds.delete(campaignId)
  if (held !== filmHolds.has(campaignId)) {
    for (const listener of filmListeners) listener()
  }
}

export function marchMs(costs: number[]): number {
  const points = costs.reduce((sum, cost) => sum + Math.max(1, cost), 0)
  return points * HOP_MS
}

function leaveCosts(spots: Spot[], hexes: CampaignHex[]): number[] {
  const plots = new Map(hexes.map((cell) => [
    spotKey(cell),
    cell.known
      ? { known: true as const, ground: cell.ground, road: cell.road, bridge: cell.bridge }
      : { known: false as const },
  ]))
  return spots.slice(0, -1).map((spot) => exitCostOf(plots.get(spotKey(spot))))
}

function trail(from: Spot, steps: Spot[]): Spot[] {
  const spots: Spot[] = []
  for (const spot of [from, ...steps]) {
    const prev = spots[spots.length - 1]
    if (prev && prev.q === spot.q && prev.r === spot.r) continue
    spots.push(spot)
  }
  return spots
}

function recorded(paths: Omit<MarchPath, "run">[], run: number): MarchPath[] {
  return paths.map((path) => ({
    id: path.id,
    spots: path.spots.map((spot) => ({ q: spot.q, r: spot.r })),
    costs: path.costs.slice(),
    run,
  }))
}

/** Replay the resolved march once per turn, from the hex each token left. */
export function useMarchFilm(campaign: CampaignDetail | null): {
  playing: boolean
  paths: MarchPath[] | null
  canReplay: boolean
  replay: () => void
  signature: string
  picture: CampaignDetail | null
  moves: CampaignDetail["playback"]["moves"]
} {
  const turn = campaign?.playback.turn ?? 0
  const moves = campaign?.playback.moves
  const hexes = campaign?.hexes
  const livePaths = useMemo(() => {
    if (!moves || !hexes) return []
    return moves.flatMap((move) => {
      const spots = trail(move.from, move.steps)
      if (spots.length < 2) return []
      const costs = move.costs && move.costs.length === spots.length - 1
        ? move.costs
        : leaveCosts(spots, hexes)
      return [{ id: move.army_id, spots, costs }]
    })
  }, [moves, hexes])
  const signature = campaign && livePaths.length > 0
    ? `${campaign.id}:${turn}:${livePaths.map((path) => `${path.id}:${path.spots.length}`).join(",")}`
    : ""
  const duration = livePaths.reduce((longest, path) => Math.max(longest, marchMs(path.costs)), 0)
  const seen = signature !== "" && sessionStorage.getItem(`hex-march:${signature}`) === "1"
  const [reel, setReel] = useState<Reel | null>(null)
  const [playing, setPlaying] = useState(false)
  const prior = useRef<CampaignDetail | null>(null)
  let active = playing && reel ? reel : null
  // A reel already on screen stays put. Later campaign updates do not rewrite it.
  if (!active && campaign && signature && !seen && reel?.signature !== signature) {
    active = {
      signature,
      paths: recorded(livePaths, 1),
      duration,
      run: 1,
      picture: prior.current ?? campaign,
      moves: moves ?? [],
    }
    setReel(active)
    setPlaying(true)
  }

  useEffect(() => {
    prior.current = campaign
  }, [campaign])

  useEffect(() => {
    if (!active) return
    const key = active.signature
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 32 : active.duration + 32
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(`hex-march:${key}`, "1")
      setPlaying(false)
    }, ms)
    return () => window.clearTimeout(timer)
  }, [active])

  const replay = useCallback(() => {
    if (!signature || playing) return
    const picture = reel?.picture ?? campaign ?? prior.current
    if (!picture) return
    sessionStorage.removeItem(`hex-march:${signature}`)
    setReel({
      signature,
      paths: recorded(livePaths, (reel?.run ?? 0) + 1),
      duration,
      run: (reel?.run ?? 0) + 1,
      picture,
      moves: moves ?? reel?.moves ?? [],
    })
    setPlaying(true)
  }, [signature, playing, livePaths, duration, reel, campaign, moves])

  const idle = { playing: false, paths: null, canReplay: signature !== "", replay, signature, picture: null, moves: [] as CampaignDetail["playback"]["moves"] }
  if (!active) return idle
  return {
    playing: true,
    paths: active.paths,
    canReplay: false,
    replay,
    signature: active.signature,
    picture: active.picture,
    moves: active.moves,
  }
}
