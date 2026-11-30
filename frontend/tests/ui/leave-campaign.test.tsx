import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactElement } from "react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

import {
  ApiError,
  DEFAULT_CAMPAIGN_RULES,
  getCampaign,
  leaveCampaign,
  listCampaigns,
  type CampaignDetail,
  type CampaignSummary,
} from "../../src/api"
import { LanguageProvider } from "../../src/i18n/language"
import { CampaignListPage } from "../../src/pages/CampaignListPage"

vi.mock("../../src/api", async () => {
  const actual = await vi.importActual<typeof import("../../src/api")>("../../src/api")
  return {
    ...actual,
    getCampaign: vi.fn(),
    leaveCampaign: vi.fn(),
    listCampaigns: vi.fn(),
  }
})

function summary(): CampaignSummary {
  return {
    id: "abc",
    name: "La mesa",
    role: "player",
    status: "active",
    phase: "orders",
  }
}

function campaign(revision: number): CampaignDetail {
  const you = {
    player_id: "p1",
    alias: "Ada",
    role: "player",
    status: "active",
    faction: "",
    color: "#7a1f2b",
    ready: true,
    orders_locked: false,
  }
  return {
    id: "abc",
    name: "La mesa",
    description: "",
    phase: "orders",
    revision,
    turn: 1,
    rules: DEFAULT_CAMPAIGN_RULES,
    members: [you],
    joined: true,
    you,
    hexes: [],
    fortresses: [],
    armies: [],
    battles: [],
    orders: {},
    playback: { turn: 0, moves: [] },
    chronicle: [],
    road_ready: [],
    lobby_ready: [],
    naming: false,
    fort_open: false,
    prep_done: [],
    prep: null,
    roads: null,
  }
}

function page(ui: ReactElement) {
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={["/campanas"]}>
        <Routes>
          <Route path="/campanas" element={ui} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

beforeEach(() => {
  vi.mocked(listCampaigns).mockReset()
  vi.mocked(getCampaign).mockReset()
  vi.mocked(leaveCampaign).mockReset()
  vi.mocked(listCampaigns).mockResolvedValue([summary()])
})

it("asks before leaving and keeps deletion as a separate action", async () => {
  const user = userEvent.setup()
  vi.mocked(getCampaign).mockResolvedValue(campaign(7))
  vi.mocked(leaveCampaign).mockResolvedValue(campaign(8))
  page(<CampaignListPage />)
  const leave = await screen.findByRole("button", { name: "Abandonar" })
  const remove = screen.getByRole("button", { name: "Eliminar" })
  expect(leave).toHaveClass("campaign-leave")
  expect(remove).toHaveClass("button-quiet")
  await user.click(leave)
  expect(leaveCampaign).not.toHaveBeenCalled()
  expect(screen.getByRole("dialog", { name: "Abandonar la campaña" })).toBeInTheDocument()
  await user.click(screen.getByRole("button", { name: "Salir de la mesa" }))
  await waitFor(() => expect(leaveCampaign).toHaveBeenCalledWith("abc", 7))
  expect(await screen.findByText("Todavía no estás en ninguna campaña.")).toBeInTheDocument()
})

it("reloads the campaign after a 409 and leaves once more", async () => {
  const user = userEvent.setup()
  let reads = 0
  vi.mocked(getCampaign).mockImplementation(async () => {
    reads += 1
    return campaign(reads === 1 ? 3 : 4)
  })
  vi.mocked(leaveCampaign)
    .mockRejectedValueOnce(new ApiError(409, {}))
    .mockResolvedValueOnce(campaign(5))
  page(<CampaignListPage />)
  await user.click(await screen.findByRole("button", { name: "Abandonar" }))
  await user.click(screen.getByRole("button", { name: "Salir de la mesa" }))
  await waitFor(() => expect(leaveCampaign).toHaveBeenCalledTimes(2))
  expect(leaveCampaign).toHaveBeenNthCalledWith(1, "abc", 3)
  expect(leaveCampaign).toHaveBeenNthCalledWith(2, "abc", 4)
  expect(getCampaign).toHaveBeenCalledTimes(2)
})

it("does not put the campaign back when a stale list arrives after leaving", async () => {
  const user = userEvent.setup()
  let releaseList: (rows: CampaignSummary[]) => void = () => undefined
  let calls = 0
  vi.mocked(listCampaigns).mockImplementation(() => {
    calls += 1
    if (calls === 1) return Promise.resolve([summary()])
    return new Promise((resolve) => {
      releaseList = resolve
    })
  })
  vi.mocked(getCampaign).mockResolvedValue(campaign(7))
  let releaseLeave: (value: CampaignDetail) => void = () => undefined
  vi.mocked(leaveCampaign).mockImplementation(
    () => new Promise((resolve) => {
      releaseLeave = resolve
    }),
  )
  page(<CampaignListPage />)
  await user.click(await screen.findByRole("button", { name: "Abandonar" }))
  await user.click(screen.getByRole("button", { name: "Salir de la mesa" }))
  const host = globalThis as {
    __hexcampaignLive?: { handlers: Set<(event: { type: "campaigns" }) => void> }
  }
  host.__hexcampaignLive?.handlers.forEach((handler) => handler({ type: "campaigns" }))
  expect(calls).toBe(2)
  releaseLeave(campaign(8))
  await waitFor(() => expect(screen.queryByText("La mesa")).not.toBeInTheDocument())
  releaseList([summary()])
  await waitFor(() => expect(screen.queryByText("La mesa")).not.toBeInTheDocument())
})
