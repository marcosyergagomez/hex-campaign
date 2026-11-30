import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { HexBoard } from "../../src/game/hex/HexBoard"
import { LanguageProvider } from "../../src/i18n/language"

it("names the map and its zoom controls", () => {
  const cells = Array.from({ length: 9 }, (_, index) => ({
    q: index - 4,
    r: 0,
    ground: "llanura",
    road: false,
    bridge: false,
  }))
  render(
    <LanguageProvider>
      <HexBoard cells={cells} anchors={[]} />
    </LanguageProvider>,
  )
  expect(screen.getByRole("img", { name: "Mapas" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Alejar el mapa" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Ajustar el mapa" })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Acercar el mapa" })).toBeInTheDocument()
})

it("selects a piece on click and does not march when the pointer is merely moving", () => {
  const order = vi.fn()
  const cells = [{ q: 0, r: 0, ground: "llanura", road: false, bridge: false }]
  const { container } = render(
    <LanguageProvider>
      <HexBoard
        cells={cells}
        anchors={[]}
        tokens={[{
          id: "army-1",
          q: 0,
          r: 0,
          kind: "army",
          faction: "",
          color: "#c0a062",
          label: "Uno",
        }]}
        movableIds={new Set(["army-1"])}
        onOrderToken={order}
        onCellClick={() => undefined}
      />
    </LanguageProvider>,
  )
  const hit = container.querySelector(".hex-token-hit")
  const svg = container.querySelector("svg.hex-board")
  if (!hit || !svg) throw new Error("missing board hit target")
  fireEvent.pointerDown(hit, { button: 0, clientX: 10, clientY: 10, pointerType: "mouse", buttons: 1 })
  fireEvent.pointerUp(hit, { button: 0, clientX: 10, clientY: 10, pointerType: "mouse", buttons: 0 })
  fireEvent.pointerMove(svg, { clientX: 40, clientY: 40, pointerType: "mouse", buttons: 0 })
  expect(order).not.toHaveBeenCalled()
  fireEvent.click(hit)
  expect(order).toHaveBeenCalledTimes(1)
  expect(order).toHaveBeenCalledWith("army-1", { q: 0, r: 0 }, "down")
  order.mockClear()
  fireEvent.pointerDown(hit, { button: 0, clientX: 10, clientY: 10, pointerType: "mouse", buttons: 1 })
  fireEvent.pointerMove(svg, { clientX: 30, clientY: 10, pointerType: "mouse", buttons: 1 })
  expect(order).toHaveBeenCalledWith("army-1", { q: 0, r: 0 }, "down")
})
