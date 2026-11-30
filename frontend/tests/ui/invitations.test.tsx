import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactElement } from "react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

import {
  createCampaignLink,
  declineCampaignInvitation,
  DEFAULT_CAMPAIGN_RULES,
  getCampaign,
  getCampaignPulse,
  identityOptions,
  joinCampaign,
  listCampaignInvitations,
  listCampaigns,
  listNotifications,
  listReceivedInvitations,
  revokeCampaignInvitation,
  type CampaignDetail,
} from "../../src/api"
import { LanguageProvider } from "../../src/i18n/language"
import { NotificationBell } from "../../src/NotificationBell"
import { CampaignDetailPage } from "../../src/pages/CampaignDetailPage"
import { CampaignListPage } from "../../src/pages/CampaignListPage"

const ID = "11111111-1111-4111-8111-111111111111"

vi.mock("../../src/api", async () => {
  const actual = await vi.importActual<typeof import("../../src/api")>("../../src/api")
  return {
    ...actual,
    createCampaignLink: vi.fn(),
    declineCampaignInvitation: vi.fn(),
    getCampaign: vi.fn(),
    getCampaignPulse: vi.fn(),
    identityOptions: vi.fn(),
    joinCampaign: vi.fn(),
    listCampaignInvitations: vi.fn(),
    listCampaigns: vi.fn(),
    listNotifications: vi.fn(),
    listReceivedInvitations: vi.fn(),
    revokeCampaignInvitation: vi.fn(),
  }
})

function ownerCampaign(): CampaignDetail {
  const you = {
    player_id: "p1",
    alias: "Ana",
    role: "owner",
    status: "active",
    faction: "",
    color: "#7a1f2b",
    ready: false,
    orders_locked: false,
  }
  return {
    id: ID,
    name: "Costa norte",
    description: "",
    phase: "recruiting",
    revision: 2,
    turn: 0,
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

function frame(path: string, element: ReactElement) {
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/campanas" element={element} />
          <Route path="/campanas/:id" element={element} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

beforeEach(() => {
  vi.mocked(createCampaignLink).mockReset()
  vi.mocked(declineCampaignInvitation).mockReset()
  vi.mocked(getCampaign).mockReset()
  vi.mocked(getCampaignPulse).mockReset()
  vi.mocked(identityOptions).mockReset()
  vi.mocked(joinCampaign).mockReset()
  vi.mocked(listCampaignInvitations).mockReset()
  vi.mocked(listCampaigns).mockReset()
  vi.mocked(listNotifications).mockReset()
  vi.mocked(listReceivedInvitations).mockReset()
  vi.mocked(revokeCampaignInvitation).mockReset()
  vi.mocked(getCampaignPulse).mockResolvedValue({ revision: 2, phase: "recruiting" })
  vi.mocked(identityOptions).mockResolvedValue({ factions: [], colors: [] })
  vi.mocked(listCampaignInvitations).mockResolvedValue([])
  vi.mocked(listNotifications).mockResolvedValue([])
})

it("creates an invitation link and copies it", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  })
  vi.mocked(getCampaign).mockResolvedValue(ownerCampaign())
  vi.mocked(createCampaignLink).mockResolvedValue("token-secreto")
  frame(`/campanas/${ID}`, <CampaignDetailPage />)

  await userEvent.click(await screen.findByRole("button", { name: "Crear enlace" }))

  const link = `${window.location.origin}/campanas?invitacion=token-secreto`
  expect(createCampaignLink).toHaveBeenCalledWith(ID)
  expect(await screen.findByLabelText("Enlace de invitación")).toHaveValue(link)
  expect(writeText).toHaveBeenCalledWith(link)
  expect(screen.getByRole("status")).toHaveTextContent("Enlace copiado.")
})

it("finds a campaign by id and joins it", async () => {
  vi.mocked(listCampaigns).mockResolvedValue([])
  vi.mocked(listReceivedInvitations).mockResolvedValue([
    { id: ID, name: "Costa norte", revision: 3 },
  ])
  vi.mocked(joinCampaign).mockResolvedValue(ownerCampaign())
  frame("/campanas", <CampaignListPage />)

  const input = await screen.findByLabelText("Identificador de la campaña")
  await userEvent.type(input, ID)
  await userEvent.click(screen.getByRole("button", { name: "Buscar" }))

  expect(await screen.findByText("Costa norte")).toBeInTheDocument()
  await userEvent.click(screen.getByRole("button", { name: "Aceptar" }))
  await waitFor(() => {
    expect(joinCampaign).toHaveBeenCalledWith(ID, 3)
  })
})

it("lets the owner revoke a pending invitation", async () => {
  let revoked = false
  vi.mocked(getCampaign).mockResolvedValue(ownerCampaign())
  vi.mocked(listCampaignInvitations).mockImplementation(async () => (
    revoked ? [] : [{ id: "44", alias: "boa", status: "pending" }]
  ))
  vi.mocked(revokeCampaignInvitation).mockImplementation(async () => {
    revoked = true
  })
  frame(`/campanas/${ID}`, <CampaignDetailPage />)

  expect(await screen.findByText("boa")).toBeInTheDocument()
  await userEvent.click(screen.getByRole("button", { name: "Cancelar invitación" }))
  await waitFor(() => {
    expect(revokeCampaignInvitation).toHaveBeenCalledWith(ID, "44")
  })
  await waitFor(() => {
    expect(screen.queryByText("boa")).not.toBeInTheDocument()
  })
})

it("declines an invitation from the bell", async () => {
  const note = {
    id: "n1",
    kind: "campaign_invite",
    payload: { campaign_id: ID, campaign_name: "Costa norte", revision: 4 },
    created_at: "2026-01-01T00:00:00Z",
    read: false,
  }
  vi.mocked(listNotifications).mockResolvedValue([note])
  vi.mocked(declineCampaignInvitation).mockImplementation(async () => {
    vi.mocked(listNotifications).mockResolvedValue([])
  })
  frame("/campanas", <NotificationBell />)

  await userEvent.click(await screen.findByRole("button", { name: "Notificaciones" }))
  await userEvent.click(await screen.findByRole("button", { name: "Rechazar" }))
  await waitFor(() => {
    expect(declineCampaignInvitation).toHaveBeenCalledWith(ID)
  })
  await waitFor(() => {
    expect(screen.queryByText("Invitación a «Costa norte»")).not.toBeInTheDocument()
  })
})
