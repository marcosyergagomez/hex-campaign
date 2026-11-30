import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { CampaignDetail } from "../src/api"
import { HOP_MS, useMarchFilm } from "../src/game/hex/useMarchFilm"

function campaign(turn: number, steps: number, revision: number): CampaignDetail {
  return {
    id: "mesa",
    revision,
    playback: {
      turn,
      moves: [{
        army_id: "army-1",
        from: { q: 0, r: 0 },
        steps: Array.from({ length: steps }, (_, index) => ({ q: index + 1, r: 0 })),
        costs: Array.from({ length: steps }, () => 1),
      }],
    },
    hexes: [],
  } as CampaignDetail
}

describe("recorded march", () => {
  afterEach(() => {
    sessionStorage.clear()
  })

  it("keeps the first reel while another update arrives", () => {
    const first = campaign(1, 2, 1)
    const { result, rerender } = renderHook(
      ({ value }: { value: CampaignDetail }) => useMarchFilm(value),
      { initialProps: { value: first } },
    )
    expect(result.current.playing).toBe(true)
    const paths = result.current.paths
    const picture = result.current.picture
    rerender({ value: campaign(2, 4, 2) })
    expect(result.current.playing).toBe(true)
    expect(result.current.paths).toBe(paths)
    expect(result.current.picture).toBe(picture)
  })

  it("plays the next turn only after the reel on screen has finished", () => {
    vi.useFakeTimers()
    const first = campaign(1, 1, 1)
    const { result, rerender } = renderHook(
      ({ value }: { value: CampaignDetail }) => useMarchFilm(value),
      { initialProps: { value: first } },
    )
    expect(result.current.signature).toContain(":1:")
    rerender({ value: campaign(2, 3, 2) })
    expect(result.current.signature).toContain(":1:")
    act(() => {
      vi.advanceTimersByTime(HOP_MS + 40)
    })
    expect(result.current.playing).toBe(true)
    expect(result.current.signature).toContain(":2:")
    vi.useRealTimers()
  })
})
