import { render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

import { loadOverview } from "../../src/api"
import { Gate } from "../../src/Gate"
import { GateBoard } from "../../src/GateBoard"
import { LanguageProvider } from "../../src/i18n/language"

vi.mock("../../src/api", async () => {
  const actual = await vi.importActual<typeof import("../../src/api")>("../../src/api")
  return {
    ...actual,
    loadOverview: vi.fn(),
    openOverviewStream: vi.fn(() => new Promise(() => undefined)),
  }
})

const FIGURES = {
  players: 12,
  playing: 4,
  campaigns: 7,
  campaigns_live: 2,
  campaigns_preparing: 3,
  campaigns_finished: 1,
  maps: 5,
}

function page(ui: ReactElement) {
  return render(<LanguageProvider><MemoryRouter>{ui}</MemoryRouter></LanguageProvider>)
}

beforeEach(() => {
  vi.mocked(loadOverview).mockReset()
})

it("shows the public figures after the landing count", async () => {
  vi.mocked(loadOverview).mockResolvedValue(FIGURES)
  page(<GateBoard />)
  expect(screen.getByRole("status")).toHaveTextContent("Contando la mesa…")
  expect(await screen.findByLabelText("La mesa")).toBeInTheDocument()
  expect(screen.getByText("Jugadores")).toBeInTheDocument()
  expect(screen.getByText("Jugando")).toBeInTheDocument()
  expect(screen.getByText("En curso")).toBeInTheDocument()
  expect(screen.getByText("Preparadas")).toBeInTheDocument()
  expect(screen.getByText("Finalizadas")).toBeInTheDocument()
  expect(screen.getByText("Mapas")).toBeInTheDocument()
  expect(screen.getByText("12")).toBeInTheDocument()
  expect(screen.getByText("4")).toBeInTheDocument()
  expect(screen.queryByRole("status")).not.toBeInTheDocument()
})

it("keeps the landing usable when the count fails", async () => {
  vi.mocked(loadOverview).mockRejectedValue(new Error("down"))
  page(<GateBoard />)
  expect(await screen.findByText("Las cifras de la mesa no están disponibles.")).toBeInTheDocument()
  expect(screen.queryByLabelText("La mesa")).not.toBeInTheDocument()
})

it("places the figures on the gate beside the story", async () => {
  vi.mocked(loadOverview).mockResolvedValue(FIGURES)
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={["/entrar"]}>
        <Routes>
          <Route element={<Gate />}>
            <Route path="/entrar" element={<p>acceso</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  expect(screen.getByRole("heading", { name: "La mesa está puesta" })).toBeInTheDocument()
  expect(await screen.findByLabelText("La mesa")).toBeInTheDocument()
  expect(screen.getByText("acceso")).toBeInTheDocument()
})
