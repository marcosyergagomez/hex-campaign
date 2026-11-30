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
  listCampaignInvitations,
  startCampaign,
  updateCampaignRules,
  type CampaignDetail,
  type CampaignMember,
} from "../../src/api"
import { LobbyRulesForm } from "../../src/pages/campaign/LobbyRulesForm"
import { LanguageProvider } from "../../src/i18n/language"
import { CampaignDetailPage } from "../../src/pages/CampaignDetailPage"

const ID = "11111111-1111-4111-8111-111111111111"

vi.mock("../../src/api", async () => {
  const actual = await vi.importActual<typeof import("../../src/api")>("../../src/api")
  return {
    ...actual,
    getCampaign: vi.fn(),
    getCampaignPulse: vi.fn(),
    identityOptions: vi.fn(),
    listCampaignInvitations: vi.fn(),
    startCampaign: vi.fn(),
    updateCampaignRules: vi.fn(),
  }
})

function member(partial: Partial<CampaignMember> & Pick<CampaignMember, "player_id" | "alias" | "role">): CampaignMember {
  return {
    status: "active",
    faction: "",
    color: "",
    ready: true,
    orders_locked: false,
    ...partial,
  }
}

function campaign(partial: Partial<CampaignDetail> = {}): CampaignDetail {
  const you = partial.you ?? member({ player_id: "p1", alias: "Ana", role: "owner" })
  return {
    id: ID,
    name: "Costa norte",
    description: "",
    phase: "recruiting",
    revision: 4,
    turn: 1,
    rules: { ...DEFAULT_CAMPAIGN_RULES, seats: 4, visibility: "home" },
    members: partial.members ?? [
      you,
      member({ player_id: "p2", alias: "Boa", role: "player", color: "#1f4d3a" }),
    ],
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
    ...partial,
  }
}

function page(element: ReactElement) {
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[`/campanas/${ID}`]}>
        <Routes>
          <Route path="/campanas/:id" element={element} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

beforeEach(() => {
  vi.mocked(getCampaign).mockReset()
  vi.mocked(getCampaignPulse).mockReset()
  vi.mocked(identityOptions).mockReset()
  vi.mocked(listCampaignInvitations).mockReset()
  vi.mocked(startCampaign).mockReset()
  vi.mocked(updateCampaignRules).mockReset()
  vi.mocked(getCampaignPulse).mockResolvedValue({ revision: 4, phase: "recruiting" })
  vi.mocked(identityOptions).mockResolvedValue({ factions: [], colors: [] })
  vi.mocked(listCampaignInvitations).mockResolvedValue([])
})

it("lets the owner lower seats and change visibility with the current revision", async () => {
  const table = campaign()
  vi.mocked(getCampaign).mockResolvedValue(table)
  vi.mocked(updateCampaignRules).mockImplementation(async (_id, revision, name, rules) => ({
    ...table,
    revision: revision + 1,
    name,
    rules,
  }))
  page(<CampaignDetailPage />)

  expect(await screen.findByRole("button", { name: "Guardar reglas" })).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText("Jugadores"), "2")
  await userEvent.selectOptions(screen.getByLabelText("Visibilidad enemiga"), "total")
  await userEvent.click(screen.getByRole("button", { name: "Guardar reglas" }))

  await waitFor(() => {
    expect(updateCampaignRules).toHaveBeenCalledWith(
      ID,
      4,
      "Costa norte",
      expect.objectContaining({
        seats: 2,
        visibility: "total",
        order_days: DEFAULT_CAMPAIGN_RULES.order_days,
        battle_days: DEFAULT_CAMPAIGN_RULES.battle_days,
        missed_turns: DEFAULT_CAMPAIGN_RULES.missed_turns,
        map_size: DEFAULT_CAMPAIGN_RULES.map_size,
      }),
    )
  })
  expect(await screen.findByText("Reglas guardadas.")).toBeInTheDocument()
})

it("hides rule editing from a player who is not the owner", async () => {
  const you = member({ player_id: "p2", alias: "Boa", role: "player", color: "#1f4d3a" })
  vi.mocked(getCampaign).mockResolvedValue(campaign({
    you,
    members: [
      member({ player_id: "p1", alias: "Ana", role: "owner" }),
      you,
    ],
  }))
  page(<CampaignDetailPage />)

  expect(await screen.findByRole("heading", { name: "Reglas" })).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Guardar reglas" })).not.toBeInTheDocument()
  expect(screen.queryByRole("checkbox", { name: /Boa/ })).not.toBeInTheDocument()
})

it("sends the co-administrators chosen before the campaign starts", async () => {
  const table = campaign({
    revision: 3,
    rules: { ...DEFAULT_CAMPAIGN_RULES, seats: 2 },
  })
  vi.mocked(getCampaign).mockResolvedValue(table)
  vi.mocked(startCampaign).mockResolvedValue({ ...table, phase: "placing", revision: 4 })
  page(<CampaignDetailPage />)

  await userEvent.click(await screen.findByRole("checkbox", { name: /Boa/ }))
  await userEvent.click(screen.getByRole("button", { name: "Iniciar campaña" }))

  await waitFor(() => {
    expect(startCampaign).toHaveBeenCalledWith(ID, 3, ["p2"])
  })
})

it("shows the turn deadline, silence and inactivity during the war", async () => {
  const you = member({ player_id: "p1", alias: "Ana", role: "owner", missed: 1 })
  vi.mocked(getCampaign).mockResolvedValue(campaign({
    phase: "orders",
    turn: 2,
    ordersDue: true,
    you,
    members: [
      you,
      member({ player_id: "p2", alias: "Boa", role: "player", status: "inactive", color: "#1f4d3a" }),
    ],
    notices: [{ code: "player_inactive", playerId: "p2", cause: "missed" }],
  }))
  page(<CampaignDetailPage />)

  const status = await screen.findByRole("region", { name: "Plazos" })
  expect(status).toHaveTextContent("Plazo de órdenes: 7 días")
  expect(status).toHaveTextContent("El plazo de órdenes se ha cumplido.")
  expect(status).toHaveTextContent("Ana lleva 1 de 2 turnos sin orden")
  expect(status).toHaveTextContent("Boa quedó inactivo por no cerrar órdenes")
})

it("keeps an unsaved seat change when another action moves the revision", () => {
  const table = campaign()
  const { rerender } = render(
    <LanguageProvider>
      <LobbyRulesForm campaign={table} busy={false} onSave={vi.fn()} />
    </LanguageProvider>,
  )
  return userEvent.selectOptions(screen.getByLabelText("Jugadores"), "2").then(() => {
    rerender(
      <LanguageProvider>
        <LobbyRulesForm campaign={{ ...table, revision: 5 }} busy={false} onSave={vi.fn()} />
      </LanguageProvider>,
    )
    expect(screen.getByLabelText("Jugadores")).toHaveValue("2")
  })
})

it("shows the battle deadline when a report is past due", async () => {
  vi.mocked(getCampaign).mockResolvedValue(campaign({
    phase: "battles",
    battles: [{
      id: "b1",
      q: 0,
      r: 0,
      army_ids: [],
      players: ["p1", "p2"],
      result: null,
      reverted: false,
      due: true,
      conflict: false,
      yours: null,
    }],
  }))
  page(<CampaignDetailPage />)
  const status = await screen.findByRole("region", { name: "Plazos" })
  expect(status).toHaveTextContent("Plazo de batallas: 7 días")
  expect(status).toHaveTextContent("El plazo de una batalla se ha cumplido.")
})

it("saves rules again with the revision read after a 409", async () => {
  const table = campaign()
  vi.mocked(getCampaign)
    .mockResolvedValueOnce(table)
    .mockResolvedValueOnce({ ...table, revision: 5 })
  vi.mocked(updateCampaignRules)
    .mockRejectedValueOnce(new ApiError(409, {}))
    .mockImplementation(async (_id, revision, name, rules) => ({
      ...table,
      revision: revision + 1,
      name,
      rules,
    }))
  page(<CampaignDetailPage />)
  await userEvent.selectOptions(await screen.findByLabelText("Jugadores"), "2")
  await userEvent.click(screen.getByRole("button", { name: "Guardar reglas" }))
  await waitFor(() => expect(updateCampaignRules).toHaveBeenCalledTimes(2))
  expect(updateCampaignRules).toHaveBeenNthCalledWith(
    2,
    ID,
    5,
    "Costa norte",
    expect.objectContaining({ seats: 2 }),
  )
})
