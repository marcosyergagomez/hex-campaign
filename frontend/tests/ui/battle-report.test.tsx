import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactElement } from "react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

import {
  ApiError,
  DEFAULT_CAMPAIGN_RULES,
  getCampaign,
  getCampaignPulse,
  identityOptions,
  reportCampaignBattle,
  type CampaignBattle,
  type CampaignDetail,
} from "../../src/api"
import { LanguageProvider } from "../../src/i18n/language"
import { CampaignDetailPage } from "../../src/pages/CampaignDetailPage"

vi.mock("../../src/api", async () => {
  const actual = await vi.importActual<typeof import("../../src/api")>("../../src/api")
  return {
    ...actual,
    getCampaign: vi.fn(),
    getCampaignPulse: vi.fn(),
    identityOptions: vi.fn(),
    reportCampaignBattle: vi.fn(),
  }
})

function campaign(revision: number, battle: Partial<CampaignBattle> = {}): CampaignDetail {
  const you = {
    player_id: "p1",
    alias: "Ada",
    role: "player" as const,
    status: "active",
    faction: "",
    color: "#7a1f2b",
    ready: true,
    orders_locked: true,
  }
  const rival = {
    ...you,
    player_id: "p2",
    alias: "Bea",
    color: "#1f4e7a",
  }
  const hexes: CampaignDetail["hexes"] = Array.from({ length: 9 }, (_, index) => ({
    q: index - 4,
    r: 0,
    ground: "llanura",
    road: false,
    bridge: false,
    known: true,
    owner_id: null,
    sight: true,
  }))
  return {
    id: "abc",
    name: "La mesa",
    description: "",
    phase: "battles",
    revision,
    turn: 1,
    rules: { ...DEFAULT_CAMPAIGN_RULES, map_size: 19, hold_turns: 3 },
    members: [you, rival],
    joined: true,
    you,
    hexes,
    fortresses: [{ q: 0, r: 0, player_id: "p2", holder_id: "p1", hold: 2 }],
    armies: [],
    battles: [{
      id: "b1",
      q: 1,
      r: 0,
      army_ids: [],
      players: ["p1", "p2"],
      result: null,
      reverted: false,
      due: false,
      conflict: false,
      yours: null,
      ...battle,
    }],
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
      <MemoryRouter initialEntries={["/campanas/abc"]}>
        <Routes>
          <Route path="/campanas/:id" element={ui} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

let reads = 0

beforeEach(() => {
  reads = 0
  vi.mocked(getCampaign).mockReset()
  vi.mocked(getCampaignPulse).mockReset()
  vi.mocked(identityOptions).mockReset()
  vi.mocked(reportCampaignBattle).mockReset()
  vi.mocked(identityOptions).mockResolvedValue({ factions: [], colors: [] })
  vi.mocked(getCampaignPulse).mockResolvedValue({ revision: 1, phase: "battles" })
  vi.mocked(getCampaign).mockImplementation(async () => {
    reads += 1
    return reads === 1 ? campaign(3) : campaign(4)
  })
})

it("sends a battle report and shows the hold while the war is open", async () => {
  const user = userEvent.setup()
  vi.mocked(reportCampaignBattle).mockResolvedValue(campaign(4, { yours: "p2" }))
  page(<CampaignDetailPage />)
  expect(await screen.findByText("Pendiente de tu informe.")).toBeInTheDocument()
  expect(screen.getByText("Ada retiene la fortaleza de Bea: 2 de 3.")).toBeInTheDocument()
  await user.click(screen.getByRole("button", { name: "Gana Bea" }))
  await waitFor(() => expect(reportCampaignBattle).toHaveBeenCalledTimes(1))
  expect(reportCampaignBattle).toHaveBeenCalledWith("abc", "b1", 3, "p2")
  expect(await screen.findByText("Esperando al rival.")).toBeInTheDocument()
})

it("reloads the campaign after a 409 and sends the report once more", async () => {
  const user = userEvent.setup()
  vi.mocked(reportCampaignBattle)
    .mockRejectedValueOnce(new ApiError(409, {}))
    .mockResolvedValueOnce(campaign(5, { yours: "p2" }))
  page(<CampaignDetailPage />)
  await user.click(await screen.findByRole("button", { name: "Gana Bea" }))
  await waitFor(() => expect(reportCampaignBattle).toHaveBeenCalledTimes(2))
  expect(reportCampaignBattle).toHaveBeenNthCalledWith(1, "abc", "b1", 3, "p2")
  expect(reportCampaignBattle).toHaveBeenNthCalledWith(2, "abc", "b1", 4, "p2")
  expect(getCampaign).toHaveBeenCalledTimes(2)
})

it("shows a disagreement while the report can still change", async () => {
  vi.mocked(getCampaign).mockResolvedValue(campaign(3, { yours: "p1", conflict: true }))
  page(<CampaignDetailPage />)
  expect(await screen.findByText("En desacuerdo. Pendiente de un administrador.")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Empate" })).toBeEnabled()
})

it("does not list a fortress the owner still holds", async () => {
  const table = campaign(3)
  table.fortresses = [{ q: 0, r: 0, player_id: "p2", holder_id: "p2", hold: 2 }]
  table.battles = []
  vi.mocked(getCampaign).mockResolvedValue(table)
  page(<CampaignDetailPage />)
  expect(await screen.findByRole("heading", { name: "La mesa" })).toBeInTheDocument()
  expect(screen.queryByRole("region", { name: "Retención" })).not.toBeInTheDocument()
})

it("stops after a 409 once the battle deadline has passed", async () => {
  const user = userEvent.setup()
  vi.mocked(getCampaign)
    .mockResolvedValueOnce(campaign(3))
    .mockResolvedValueOnce(campaign(4, { due: true, yours: null }))
  vi.mocked(reportCampaignBattle).mockRejectedValueOnce(new ApiError(409, {}))
  page(<CampaignDetailPage />)
  await user.click(await screen.findByRole("button", { name: "Gana Bea" }))
  expect(await screen.findByText("El plazo venció. Un administrador tiene que anotarla.")).toBeInTheDocument()
  expect(reportCampaignBattle).toHaveBeenCalledTimes(1)
  expect(screen.queryByText("No se ha podido anotar la batalla.")).not.toBeInTheDocument()
})

it("hides the form once the battle deadline has passed", async () => {
  vi.mocked(getCampaign).mockResolvedValue(campaign(3, { yours: null, due: true }))
  page(<CampaignDetailPage />)
  expect(await screen.findByText("El plazo venció. Un administrador tiene que anotarla.")).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Empate" })).not.toBeInTheDocument()
})
