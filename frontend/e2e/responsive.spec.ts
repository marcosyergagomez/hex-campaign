import { expect, test } from "@playwright/test"

import { installApi } from "./api"

const screens = [
  { name: "phone portrait", width: 390, height: 844 },
  { name: "phone landscape", width: 844, height: 390 },
  { name: "iPad portrait", width: 820, height: 1180 },
  { name: "iPad landscape", width: 1180, height: 820 },
]

for (const screen of screens) {
  test.describe(screen.name, () => {
    test.use({
      viewport: { width: screen.width, height: screen.height },
      hasTouch: true,
      isMobile: true,
    })

    test("keeps navigation, board and instructions usable", async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem("hex-campaign-language", "es")
      })
      await installApi(page)
      await page.goto("/entrar")
      await page.getByLabel("Correo").fill("ada@example.com")
      await page.getByLabel("Contraseña").fill("clave-segura")
      await page.getByRole("button", { name: "Entrar" }).click()
      await page.getByRole("link", { name: /La mesa/ }).click()
      await expect(page.getByRole("heading", { name: "La mesa" })).toBeVisible()

      const navigation = page.locator(".app-nav a")
      for (const link of await navigation.all()) {
        await expect(link).toBeVisible()
        const bounds = await link.boundingBox()
        expect(bounds?.height).toBeGreaterThanOrEqual(44)
      }

      const board = page.locator(".hex-viewport")
      await expect(board).toBeVisible()
      const boardBounds = await board.boundingBox()
      expect(boardBounds?.height).toBeGreaterThanOrEqual(160)
      expect(boardBounds?.width).toBeGreaterThanOrEqual(240)

      const hint = page.locator(".play-dock-copy .hint")
      await hint.scrollIntoViewIfNeeded()
      await expect(hint).toBeVisible()
      await expect(hint).toBeInViewport()

      const zoom = page.getByRole("button", { name: "Acercar el mapa" })
      await zoom.scrollIntoViewIfNeeded()
      const zoomBounds = await zoom.boundingBox()
      expect(zoomBounds?.height).toBeGreaterThanOrEqual(44)
      expect(zoomBounds?.width).toBeGreaterThanOrEqual(44)
      await zoom.click()
      await expect(page.getByRole("button", { name: "Ajustar el mapa" })).toHaveText("150%")

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(1)
    })
  })
}
