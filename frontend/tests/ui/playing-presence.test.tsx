import { render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { usePlayingPresence } from "../../src/pages/campaign/usePlayingPresence"

function Probe() {
  usePlayingPresence()
  return null
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it("announces the open campaign and stops when it closes", async () => {
  const bodies: string[] = []
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body))
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal("fetch", fetchMock)
  const view = render(<Probe />)
  await vi.waitFor(() => {
    expect(bodies).toContain('{"playing":true}')
  })
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/presence",
    expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
    }),
  )
  view.unmount()
  await vi.waitFor(() => {
    expect(bodies.at(-1)).toBe('{"playing":false}')
  })
})
