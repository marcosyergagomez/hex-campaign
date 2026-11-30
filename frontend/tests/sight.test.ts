import { describe, expect, it } from "vitest"

import type { CampaignDetail } from "../src/api"
import { watchedDim } from "../src/pages/campaign/phase"

function campaign(
  visibility: CampaignDetail["rules"]["visibility"],
  hexes: { q: number; known: boolean; sight: boolean }[],
): CampaignDetail {
  return {
    rules: { visibility },
    hexes: hexes.map((cell) => ({
      q: cell.q,
      r: 0,
      ground: "llanura",
      road: false,
      bridge: false,
      known: cell.known,
      sight: cell.sight,
    })),
  } as CampaignDetail
}

describe("fog during orders", () => {
  it("dims only the known hexes the server still marks out of sight", () => {
    const dimmed = watchedDim(campaign("home", [
      { q: 0, known: true, sight: true },
      { q: 1, known: true, sight: false },
      { q: 2, known: false, sight: false },
    ]))
    expect(dimmed).toEqual([{ q: 1, r: 0 }])
  })

  it("leaves the whole map clear when everyone is visible", () => {
    const dimmed = watchedDim(campaign("total", [
      { q: 0, known: true, sight: false },
    ]))
    expect(dimmed).toEqual([])
  })
})
