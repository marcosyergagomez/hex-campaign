/** Plan a march the same way the server spends movement: you pay to leave a hex. */

import {
  EXPLORER_GAZE_BONUS,
  EXPLORER_MOVE_BONUS,
  exitCostOfGround,
  gazeOf,
  isImpassable,
  roadRefundOf,
} from "./terrainContract"

export { EXPLORER_GAZE_BONUS, EXPLORER_MOVE_BONUS }

export type Spot = { q: number; r: number }

export type OrderPlot = {
  known: boolean
  ground?: string
  road?: boolean
  bridge?: boolean
}

const STEPS: Spot[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
]

export function spotKey(spot: Spot): string {
  return `${spot.q},${spot.r}`
}

export function moveBudget(movement: number, kind: "army" | "explorer"): number {
  return movement + (kind === "explorer" ? EXPLORER_MOVE_BONUS : 0)
}

/** How far a token sees from the ground it stands on. Mirrors the server. */
export function gazeReach(ground: string | undefined, explorer: boolean): number {
  return gazeOf(ground) + (explorer ? EXPLORER_GAZE_BONUS : 0)
}

/** Points to leave this hex. Unknown ground is treated as plain. */
export function exitCostOf(plot: OrderPlot | undefined): number {
  return exitCost(plot)
}

export function hexDistance(left: Spot, right: Spot): number {
  return (Math.abs(left.q - right.q) + Math.abs(left.q + left.r - right.q - right.r) + Math.abs(left.r - right.r)) / 2
}

export function routeTo(input: {
  origin: Spot
  path: Spot[]
  target: Spot
  budget: number
  paid: number
  kind: "army" | "explorer"
  plots: Map<string, OrderPlot>
  board: Set<string>
  forts: Set<string>
  blocked: Set<string>
}): Spot[] | null {
  const trail = [input.origin, ...input.path]
  const back = trail.findIndex((spot) => spot.q === input.target.q && spot.r === input.target.r)
  if (back >= 0) return input.path.slice(0, back)
  const walked = walk(input.origin, input.path, input.budget, input.paid, input.plots)
  if (!walked) return null
  if (walked.stuck) return null
  const extra = search(walked.at, walked.budget, walked.paid, input.target, input)
  if (!extra) return null
  return [...input.path, ...extra]
}

function adjacent(left: Spot, right: Spot): boolean {
  return STEPS.some((step) => left.q + step.q === right.q && left.r + step.r === right.r)
}

function exitCost(plot: OrderPlot | undefined): number {
  if (!plot?.known) return 1
  return exitCostOfGround(plot.ground, plot.road === true, plot.bridge === true)
}

export function roadRefund(plot: OrderPlot | undefined): number {
  if (!plot?.known) return 0
  return roadRefundOf(plot.ground, plot.road === true)
}

function blockedStep(spot: Spot, target: Spot, blocked: Set<string>): boolean {
  return blocked.has(spotKey(spot)) && !(spot.q === target.q && spot.r === target.r)
}

function legal(
  spot: Spot,
  target: Spot,
  kind: "army" | "explorer",
  plots: Map<string, OrderPlot>,
  board: Set<string>,
  forts: Set<string>,
  blocked: Set<string>,
): boolean {
  const key = spotKey(spot)
  if (!board.has(key) || blockedStep(spot, target, blocked)) return false
  if (kind === "explorer" && forts.has(key)) return false
  const plot = plots.get(key)
  return !(plot?.known && isImpassable(plot.ground))
}

function walk(
  origin: Spot,
  path: Spot[],
  budget: number,
  paid: number,
  plots: Map<string, OrderPlot>,
): { at: Spot; budget: number; paid: number; stuck: boolean } | null {
  let at = origin
  for (let index = 0; index < path.length; index += 1) {
    const step = path[index]
    if (!adjacent(at, step)) return null
    const stood = plots.get(spotKey(at))
    const cost = exitCost(stood)
    const last = index === path.length - 1
    while (paid < cost) {
      if (budget <= 0) {
        // Server keeps the intent and the partial abono; the army has not left yet.
        return last ? { at, budget: 0, paid, stuck: true } : null
      }
      budget -= 1
      paid += 1
    }
    budget += roadRefund(stood)
    paid = 0
    at = step
  }
  return { at, budget, paid, stuck: false }
}

/** How many ordered hexes this turn actually enters. The last one may stay unpaid. */
export function stepsEntered(
  origin: Spot,
  path: Spot[],
  budget: number,
  paid: number,
  plots: Map<string, OrderPlot>,
): number {
  if (path.length === 0) return 0
  const walked = walk(origin, path, budget, paid, plots)
  if (!walked) return 0
  return walked.stuck ? path.length - 1 : path.length
}

type MarchNode = {
  at: Spot
  budget: number
  paid: number
  parent: number
  via: Spot | null
}

type AimNode = MarchNode & { depth: number; lean: number }

type MarchWorld = {
  kind: "army" | "explorer"
  plots: Map<string, OrderPlot>
  board: Set<string>
  forts: Set<string>
  blocked: Set<string>
  target: Spot
}

type Departure = {
  next: Spot
  budget: number
  paid: number
  /** Unpaid exit, or an enemy army the order may finish on but not cross. */
  terminal: boolean
}

function departures(node: MarchNode, input: MarchWorld): Departure[] {
  const stood = input.plots.get(spotKey(node.at))
  const cost = exitCost(stood)
  const leaves: Departure[] = []
  for (const step of STEPS) {
    const next = { q: node.at.q + step.q, r: node.at.r + step.r }
    if (!legal(next, input.target, input.kind, input.plots, input.board, input.forts, input.blocked)) {
      continue
    }
    let left = node.budget
    let progress = node.paid
    if (left <= 0 && progress < cost) continue
    while (progress < cost && left > 0) {
      left -= 1
      progress += 1
    }
    if (progress < cost) {
      if (node.budget > 0 || node.paid > 0) {
        leaves.push({ next, budget: left, paid: progress, terminal: true })
      }
      continue
    }
    leaves.push({
      next,
      budget: left + roadRefund(stood),
      paid: 0,
      terminal: input.blocked.has(spotKey(next)),
    })
  }
  return leaves
}

function materialize(nodes: MarchNode[], index: number): Spot[] {
  const path: Spot[] = []
  for (let cursor = index; cursor >= 0; cursor = nodes[cursor].parent) {
    const via = nodes[cursor].via
    if (via) path.push(via)
  }
  path.reverse()
  return path
}

function search(
  start: Spot,
  budget: number,
  paid: number,
  target: Spot,
  input: {
    kind: "army" | "explorer"
    plots: Map<string, OrderPlot>
    board: Set<string>
    forts: Set<string>
    blocked: Set<string>
  },
): Spot[] | null {
  if (start.q === target.q && start.r === target.r) return []
  const nodes: MarchNode[] = [{ at: start, budget, paid, parent: -1, via: null }]
  const queue = [0]
  const seen = new Set<string>([`${spotKey(start)}:${budget}:${paid}`])
  const world = { ...input, target }
  while (queue.length > 0) {
    const index = queue.shift()
    if (index === undefined) break
    const node = nodes[index]
    for (const leave of departures(node, world)) {
      const child: MarchNode = {
        at: leave.next,
        budget: leave.budget,
        paid: leave.terminal ? leave.paid : 0,
        parent: index,
        via: leave.next,
      }
      if (leave.next.q === target.q && leave.next.r === target.r) {
        nodes.push(child)
        return materialize(nodes, nodes.length - 1)
      }
      if (leave.terminal) continue
      const mark = `${spotKey(leave.next)}:${leave.budget}:0`
      if (seen.has(mark)) continue
      seen.add(mark)
      nodes.push(child)
      queue.push(nodes.length - 1)
    }
  }
  return null
}

/** Order aimed at `target`, cut at the closest hex this turn's points can still order. */
export function approach(input: {
  origin: Spot
  target: Spot
  budget: number
  paid: number
  kind: "army" | "explorer"
  plots: Map<string, OrderPlot>
  board: Set<string>
  forts: Set<string>
  blocked: Set<string>
  /** Friendly armies already finishing here. This order may cross them, not end on them. */
  reserved?: Set<string>
}): Spot[] {
  if (input.origin.q === input.target.q && input.origin.r === input.target.r) return []
  const world: MarchWorld = {
    kind: input.kind,
    plots: input.plots,
    board: input.board,
    forts: input.forts,
    blocked: input.blocked,
    target: input.target,
  }
  const originDist = hexDistance(input.origin, input.target)
  const nodes: AimNode[] = [{
    at: input.origin,
    budget: input.budget,
    paid: input.paid,
    parent: -1,
    via: null,
    depth: 0,
    lean: originDist,
  }]
  let frontier = [0]
  const seen = new Set<string>([`${spotKey(input.origin)}:${input.budget}:${input.paid}`])
  let bestIndex = -1
  let bestDist = originDist
  let bestLen = 0
  let bestLean = originDist
  while (frontier.length > 0) {
    const next: number[] = []
    for (const index of frontier) {
      const node = nodes[index]
      const leaves = departures(node, world)
      leaves.sort((left, right) => hexDistance(left.next, input.target) - hexDistance(right.next, input.target))
      for (const leave of leaves) {
        const key = spotKey(leave.next)
        const depth = node.depth + 1
        const dist = hexDistance(leave.next, input.target)
        const lean = node.lean + dist
        let child = -1
        const keep = () => {
          if (child >= 0) return child
          nodes.push({
            at: leave.next,
            budget: leave.budget,
            paid: leave.terminal ? leave.paid : 0,
            parent: index,
            via: leave.next,
            depth,
            lean,
          })
          child = nodes.length - 1
          return child
        }
        if (!input.reserved?.has(key)) {
          const closer = dist < bestDist
            || (dist === bestDist && depth < bestLen)
            || (dist === bestDist && depth === bestLen && lean < bestLean)
          if (closer) {
            bestIndex = keep()
            bestDist = dist
            bestLen = depth
            bestLean = lean
          }
        }
        if (leave.terminal) continue
        const mark = `${key}:${leave.budget}:0`
        if (seen.has(mark)) continue
        seen.add(mark)
        next.push(keep())
      }
    }
    frontier = next
  }
  return bestIndex < 0 ? [] : materialize(nodes, bestIndex)
}
