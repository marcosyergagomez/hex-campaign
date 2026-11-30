import { afterEach, expect, it, vi } from "vitest"

import { ApiError } from "../src/api/http"
import { loadOverview } from "../src/api/overview"

const BOARD = {
  players: 2,
  playing: 1,
  campaigns: 4,
  campaigns_live: 1,
  campaigns_preparing: 2,
  campaigns_finished: 1,
  maps: 3,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

it("reads the public figures without sending the session cookie", async () => {
  const fetchMock = vi.fn(async () => respond(BOARD))
  vi.stubGlobal("fetch", fetchMock)
  await expect(loadOverview()).resolves.toEqual(BOARD)
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit
  expect(init.credentials).toBe("omit")
})

it("rejects a body that is not the contract", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => respond({ players: 1.5 })),
  )
  await expect(loadOverview()).rejects.toBeInstanceOf(ApiError)
})

it("rejects a failed request", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("offline")
    }),
  )
  await expect(loadOverview()).rejects.toMatchObject({ status: 0 })
})
