import { useLayoutEffect, useRef, type RefObject } from "react"

import { hexCenter } from "./geometry"
import { HOP_MS, type MarchPath } from "./useMarchFilm"

/** Moves token nodes along a resolved march. The schedule lives in useMarchFilm. */
export function useMarchGlide(
  layer: RefObject<SVGGElement | null>,
  march: MarchPath[] | null,
  marchKey: string,
  size: number,
) {
  const marchRef = useRef(march)
  marchRef.current = march
  const clock = useRef<{ key: string; started: number } | null>(null)
  // Restart only when the march itself changes. A live reload must not cut the glide.
  useLayoutEffect(() => {
    const host = layer.current
    const moves = marchRef.current
    if (!host || !moves || moves.length === 0 || !marchKey) {
      clock.current = null
      return
    }
    if (clock.current?.key !== marchKey) clock.current = { key: marchKey, started: performance.now() }
    const started = clock.current.started
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const tracks = moves.flatMap((move) => {
      const node = host.querySelector<SVGGElement>(`[data-token="${CSS.escape(move.id)}"]`)
      if (!node || move.spots.length === 0) return []
      const costs = move.costs.length === move.spots.length - 1
        ? move.costs
        : move.spots.slice(0, -1).map(() => 1)
      const weights = costs.map((cost) => Math.max(1, cost))
      const total = weights.reduce((sum, cost) => sum + cost, 0)
      return [{
        node,
        points: move.spots.map((spot) => hexCenter(spot.q, spot.r, size)),
        weights,
        span: Math.max(HOP_MS, total * HOP_MS),
      }]
    })
    if (tracks.length === 0) return
    const draw = (now: number) => {
      let running = false
      const elapsed = now - started
      for (const track of tracks) {
        const progress = reduced ? 1 : Math.min(1, elapsed / track.span)
        const point = pointOnPath(track.points, track.weights, progress)
        track.node.setAttribute("transform", `translate(${point.x} ${point.y})`)
        if (progress < 1) running = true
      }
      return running
    }
    let frame = 0
    const loop = (now: number) => {
      if (draw(now)) frame = requestAnimationFrame(loop)
    }
    if (draw(performance.now())) frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [layer, marchKey, size])
}

function pointOnPath(
  points: { x: number; y: number }[],
  weights: number[],
  progress: number,
): { x: number; y: number } {
  const last = points[points.length - 1]
  if (points.length === 1 || progress <= 0) return points[0]
  if (progress >= 1) return last
  const total = weights.reduce((sum, cost) => sum + cost, 0)
  let remain = progress * total
  for (let index = 0; index < weights.length; index += 1) {
    const weight = weights[index]
    if (remain <= weight || index === weights.length - 1) {
      const rest = Math.min(1, remain / weight)
      const from = points[index]
      const to = points[index + 1]
      return {
        x: from.x + (to.x - from.x) * rest,
        y: from.y + (to.y - from.y) * rest,
      }
    }
    remain -= weight
  }
  return last
}
