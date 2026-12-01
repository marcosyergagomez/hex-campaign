import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react"

import { axialFromPixel } from "./geometry"
import type { Spot } from "./boardTypes"

export type TokenPress = { id: string; x: number; y: number; q: number; r: number; armed: boolean }

export type TokenTap = { id: string; at: number }

export function useBoardPointer({
  size,
  sizeRef,
  spotAtRef,
  movableIds,
  onOrderToken,
  onTokenDrop,
}: {
  size: number
  sizeRef: RefObject<number>
  spotAtRef?: { current: ((clientX: number, clientY: number) => Spot | null) | null }
  movableIds?: ReadonlySet<string>
  onOrderToken?: (id: string, spot: Spot, phase: "down" | "move") => void
  onTokenDrop?: (id: string, spot: Spot) => void
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragToken = useRef<string | null>(null)
  const dragHome = useRef<string | null>(null)
  const leftHome = useRef(false)
  const draggedAt = useRef(0)
  const orderRef = useRef(onOrderToken)
  orderRef.current = onOrderToken
  const pendingAim = useRef<{ id: string; spot: Spot } | null>(null)
  const aimFrame = useRef(0)

  function flushAim() {
    if (aimFrame.current) {
      cancelAnimationFrame(aimFrame.current)
      aimFrame.current = 0
    }
    const aim = pendingAim.current
    pendingAim.current = null
    if (aim) orderRef.current?.(aim.id, aim.spot, "move")
  }

  function queueAim(id: string, spot: Spot) {
    const pending = pendingAim.current
    if (pending && pending.id === id && pending.spot.q === spot.q && pending.spot.r === spot.r) return
    pendingAim.current = { id, spot }
    if (aimFrame.current) return
    aimFrame.current = requestAnimationFrame(() => {
      aimFrame.current = 0
      const next = pendingAim.current
      pendingAim.current = null
      if (next) orderRef.current?.(next.id, next.spot, "move")
    })
  }
  const tokenPress = useRef<TokenPress | null>(null)
  const tokenTap = useRef<TokenTap | null>(null)
  const finger = useRef({ x: 0, y: 0, moved: false })
  const [dragging, setDragging] = useState(false)

  function onPointerDown(event: PointerEvent<SVGElement>) {
    if (event.pointerType === "mouse") return
    finger.current.x = event.clientX
    finger.current.y = event.clientY
    finger.current.moved = false
  }

  function hexFromEvent(event: PointerEvent<SVGElement>): Spot | null {
    const svg = svgRef.current
    if (!svg) return null
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const matrix = svg.getScreenCTM()
    if (!matrix) return null
    const local = point.matrixTransform(matrix.inverse())
    return axialFromPixel(local.x, local.y, size)
  }

  useEffect(() => {
    if (!spotAtRef) return
    spotAtRef.current = (clientX, clientY) => {
      const svg = svgRef.current
      if (!svg) return null
      const rect = svg.getBoundingClientRect()
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null
      }
      const point = svg.createSVGPoint()
      point.x = clientX
      point.y = clientY
      const matrix = svg.getScreenCTM()
      if (!matrix) return null
      const local = point.matrixTransform(matrix.inverse())
      return axialFromPixel(local.x, local.y, sizeRef.current)
    }
    return () => {
      spotAtRef.current = null
    }
  }, [spotAtRef, sizeRef])

  useEffect(() => () => {
    if (aimFrame.current) cancelAnimationFrame(aimFrame.current)
  }, [])

  function onPointerMove(event: PointerEvent<SVGElement>) {
    if (event.pointerType !== "mouse") {
      const dx = event.clientX - finger.current.x
      const dy = event.clientY - finger.current.y
      if (dx * dx + dy * dy > 64) finger.current.moved = true
    }
    const start = tokenPress.current
    // A click used to leave the press armed, so the next hover painted a march.
    const mouseReleased = event.pointerType === "mouse" && (event.buttons & 1) === 0
    if (mouseReleased) {
      if (start && !start.armed) tokenPress.current = null
      return
    }
    if (start && !start.armed && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
      if (movableIds?.has(start.id) && (onOrderToken || onTokenDrop)) {
        start.armed = true
        dragToken.current = start.id
        dragHome.current = `${start.q},${start.r}`
        leftHome.current = false
        setDragging(true)
        svgRef.current?.setPointerCapture(event.pointerId)
        if (onOrderToken) onOrderToken(start.id, { q: start.q, r: start.r }, "down")
      }
    }
    const id = dragToken.current
    if (!id || !onOrderToken) return
    const spot = hexFromEvent(event)
    if (!spot) return
    const key = `${spot.q},${spot.r}`
    if (dragHome.current === key) {
      if (leftHome.current) queueAim(id, spot)
      return
    }
    leftHome.current = true
    queueAim(id, spot)
  }

  function onPointerUp(event: PointerEvent<SVGElement>) {
    flushAim()
    const id = dragToken.current
    const spot = id && onTokenDrop ? hexFromEvent(event) : null
    const moved = tokenPress.current?.armed === true
    if (moved && onOrderToken) draggedAt.current = performance.now()
    dragToken.current = null
    dragHome.current = null
    leftHome.current = false
    tokenPress.current = null
    setDragging(false)
    if (id && spot && onTokenDrop && moved) onTokenDrop(id, spot)
  }

  return { svgRef, dragging, tokenPress, tokenTap, draggedAt, finger, onPointerDown, onPointerMove, onPointerUp }
}
