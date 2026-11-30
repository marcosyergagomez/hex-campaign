import { describe, expect, it } from "vitest"

import {
  EXPLORER_GAZE_BONUS,
  EXPLORER_MOVE_BONUS,
  approach,
  exitCostOf,
  moveBudget,
  routeTo,
  spotKey,
} from "../src/game/hex/orders"

function plot(ground: string, extras: { road?: boolean; bridge?: boolean } = {}) {
  return { known: true, ground, road: false, bridge: false, ...extras }
}

function board(cells: { q: number; r: number; ground: string; road?: boolean; bridge?: boolean }[]) {
  const plots = new Map()
  const keys = new Set<string>()
  for (const cell of cells) {
    const key = spotKey(cell)
    keys.add(key)
    plots.set(key, plot(cell.ground, cell))
  }
  return { plots, board: keys, forts: new Set<string>(), blocked: new Set<string>() }
}

describe("order planning", () => {
  it("explorer bonuses match the campaign rules", () => {
    expect(EXPLORER_MOVE_BONUS).toBe(4)
    expect(EXPLORER_GAZE_BONUS).toBe(5)
    expect(moveBudget(3, "army")).toBe(3)
    expect(moveBudget(3, "explorer")).toBe(7)
  })

  it("deep woods can be ordered with movement 2 via a partial exit payment", () => {
    const deep = { q: 0, r: 0, ground: "bosque_profundo" }
    const plains = { q: 1, r: 0, ground: "llanura" }
    const world = board([deep, plains])
    expect(exitCostOf(world.plots.get(spotKey(deep)))).toBe(3)
    const path = routeTo({
      origin: deep,
      path: [],
      target: plains,
      budget: 2,
      paid: 0,
      kind: "army",
      ...world,
    })
    expect(path).toEqual([{ q: 1, r: 0 }])
  })

  it("a carried abono finishes the deep woods exit when the rest is paid", () => {
    const deep = { q: 0, r: 0, ground: "bosque_profundo" }
    const plains = { q: 1, r: 0, ground: "llanura" }
    const world = board([deep, plains])
    const path = routeTo({
      origin: deep,
      path: [],
      target: plains,
      budget: 2,
      paid: 2,
      kind: "army",
      ...world,
    })
    expect(path).toEqual([{ q: 1, r: 0 }])
  })

  it("a full plain march still spends one point per exit", () => {
    const a = { q: 0, r: 0, ground: "llanura" }
    const b = { q: 1, r: 0, ground: "llanura" }
    const c = { q: 2, r: 0, ground: "llanura" }
    const world = board([a, b, c])
    const path = routeTo({
      origin: a,
      path: [],
      target: c,
      budget: 2,
      paid: 0,
      kind: "army",
      ...world,
    })
    expect(path).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }])
  })
})

describe("approach", () => {
  function march(input: {
    cells: { q: number; r: number; ground: string; road?: boolean }[]
    origin: { q: number; r: number }
    target: { q: number; r: number }
    budget: number
    kind?: "army" | "explorer"
    paid?: number
    blocked?: string[]
    reserved?: string[]
    forts?: string[]
  }) {
    const world = board(input.cells)
    for (const fort of input.forts ?? []) world.forts.add(fort)
    for (const spot of input.blocked ?? []) world.blocked.add(spot)
    return approach({
      origin: input.origin,
      target: input.target,
      budget: input.budget,
      paid: input.paid ?? 0,
      kind: input.kind ?? "army",
      ...world,
      reserved: new Set(input.reserved ?? []),
    })
  }

  it("stops on open ground where this turn's points run out", () => {
    const cells = [0, 1, 2, 3, 4, 5].map((q) => ({ q, r: 0, ground: "llanura" }))
    expect(march({
      cells,
      origin: cells[0],
      target: cells[5],
      budget: 2,
    })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }])
  })

  it("aims straight at the clicked hex", () => {
    const cells = [0, 1, 2, 3].map((q) => ({ q, r: 0, ground: "llanura" }))
    expect(march({
      cells,
      origin: cells[0],
      target: cells[3],
      budget: 3,
    })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }])
  })

  it("banks a partial exit when the next ground costs more than the points left", () => {
    const cells = [
      { q: 0, r: 0, ground: "llanura" },
      { q: 1, r: 0, ground: "llanura" },
      { q: 2, r: 0, ground: "montana" },
      { q: 3, r: 0, ground: "llanura" },
      { q: 4, r: 0, ground: "llanura" },
    ]
    expect(march({
      cells,
      origin: cells[0],
      target: cells[4],
      budget: 3,
    })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }])
  })

  it("follows a road farther than the raw budget", () => {
    const cells = [0, 1, 2, 3].map((q) => ({ q, r: 0, ground: "bosque", road: true }))
    expect(march({
      cells,
      origin: cells[0],
      target: cells[3],
      budget: 1,
    })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }])
  })

  it("does not enter a known lake on the way", () => {
    const cells = [
      { q: 0, r: 0, ground: "llanura" },
      { q: 1, r: 0, ground: "lago" },
      { q: 2, r: 0, ground: "llanura" },
    ]
    expect(march({
      cells,
      origin: cells[0],
      target: cells[2],
      budget: 3,
    })).toEqual([])
  })

  it("can finish on an enemy army and not walk through it", () => {
    const cells = [0, 1, 2, 3].map((q) => ({ q, r: 0, ground: "llanura" }))
    expect(march({
      cells,
      origin: cells[0],
      target: cells[2],
      budget: 4,
      blocked: ["2,0"],
    })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }])
    expect(march({
      cells,
      origin: cells[0],
      target: cells[3],
      budget: 4,
      blocked: ["2,0"],
    })).toEqual([{ q: 1, r: 0 }])
  })

  it("will not end on another friendly army", () => {
    const cells = [0, 1, 2].map((q) => ({ q, r: 0, ground: "llanura" }))
    expect(march({
      cells,
      origin: cells[0],
      target: cells[2],
      budget: 3,
      reserved: ["2,0"],
    })).toEqual([{ q: 1, r: 0 }])
  })

  it("keeps an explorer out of a fortress", () => {
    const cells = [
      { q: 0, r: 0, ground: "llanura" },
      { q: 1, r: 0, ground: "llanura" },
    ]
    expect(march({
      cells,
      origin: cells[0],
      target: cells[1],
      budget: 3,
      kind: "explorer",
      forts: ["1,0"],
    })).toEqual([])
  })

  it("clears the order when the aim is the hex the piece already occupies", () => {
    const origin = { q: 0, r: 0, ground: "llanura" }
    expect(march({
      cells: [origin],
      origin,
      target: origin,
      budget: 3,
    })).toEqual([])
  })
})
