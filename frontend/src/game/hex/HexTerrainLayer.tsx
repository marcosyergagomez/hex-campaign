import { memo, useDeferredValue, useMemo, type ReactNode, type RefObject } from "react"

import { useI18n } from "../../i18n/language"
import {
  SIZE,
  measure,
  type BoardBounds,
  type OwnedCell,
  type Placed,
  type Spot,
  type TerritoryPlayer,
} from "./boardTypes"
import { lakeOutlines, riverShapes, roadPaths, terrainOutlines, territoryOutlines, type RiverShape } from "./courses"
import { hexCenter, hexPoints } from "./geometry"
import { GROUND_LABEL, GROUND_TIP, GROUND_TIP_ON_ROAD } from "./grounds"
import { EARTH, Fields, noise, OrnamentArt, ornaments } from "./TerrainArt"

const STEPS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]

type PlacedSpot = Spot & { x: number; y: number }

type TerrainRegion = { owner_id: string; outline: string; clip: string; player: TerritoryPlayer }

export type BoardPick = {
  onCellClick?: (cell: OwnedCell) => void
  onPaint?: (cells: Array<OwnedCell | Spot>) => void
  beginPaint: (cell: OwnedCell | Spot) => void
}

export type TerrainScene = {
  boardId: string
  size: number
  points: string
  placed: Placed[]
  groundPlaced: Placed[]
  hidden: PlacedSpot[]
  ghosted: PlacedSpot[]
  extent: PlacedSpot[]
  bounds: BoardBounds | null
  forts: Set<string>
  players: TerritoryPlayer[]
  rivers: RiverShape[]
  roads: string[]
  lakes: string[]
  regions: { ground: string; color: string; path: string }[]
  territories: TerrainRegion[]
  sceneryArt: ReactNode
  cellCount: number
}

export function useTerrainScene({
  cells,
  unknown,
  ghosts,
  anchors,
  size,
  players,
  boardId,
}: {
  cells: OwnedCell[]
  unknown: Spot[]
  ghosts: Spot[]
  anchors: Spot[]
  size: number
  players: TerritoryPlayer[]
  boardId: string
}): TerrainScene {
  const points = hexPoints(size)
  const placed = useMemo(
    () => cells.map((cell) => ({ ...cell, ...hexCenter(cell.q, cell.r, size) })),
    [cells, size],
  )
  const hidden = useMemo(
    () => unknown.map((cell) => ({ ...cell, ...hexCenter(cell.q, cell.r, size) })),
    [unknown, size],
  )
  const ghosted = useMemo(
    () => ghosts.map((cell) => ({ ...cell, ...hexCenter(cell.q, cell.r, size) })),
    [ghosts, size],
  )
  const extent = useMemo(() => [...placed, ...hidden, ...ghosted], [placed, hidden, ghosted])
  // Art can lag behind the stroke so pointer sampling stays responsive.
  const artCells = useDeferredValue(cells)
  // Ground art stays put when only a road flag changes. Road strokes use the other key.
  const groundKey = useMemo(
    () => artCells.map((cell) => `${cell.q},${cell.r},${cell.ground},${cell.owner_id ?? ""}`).join(";"),
    [artCells],
  )
  const roadKey = useMemo(
    () => artCells.map((cell) => `${cell.q},${cell.r},${cell.road ? 1 : 0},${cell.bridge ? 1 : 0}`).join(";"),
    [artCells],
  )
  const groundPlaced = useMemo(
    () => artCells.map((cell) => ({ ...cell, ...hexCenter(cell.q, cell.r, size) })),
    [groundKey, size],
  )
  const roadPlaced = useMemo(
    () => artCells.map((cell) => ({ ...cell, ...hexCenter(cell.q, cell.r, size) })),
    [roadKey, size],
  )
  const territories = useMemo(() => territoryOutlines(groundPlaced, size).flatMap((region) => {
    const player = players.find((item) => item.player_id === region.owner_id)
    return player?.color ? [{ ...region, player }] : []
  }), [groundPlaced, size, players])
  const forts = useMemo(
    () => new Set(anchors.map((spot) => `${spot.q},${spot.r}`)),
    [anchors],
  )
  const rivers = useMemo(() => riverShapes(groundPlaced, size), [groundPlaced, size])
  const roads = useMemo(() => roadPaths(roadPlaced, size, anchors), [roadPlaced, size, anchors])
  const lakes = useMemo(() => lakeOutlines(groundPlaced, size), [groundPlaced, size])
  const regions = useMemo(() => Object.entries(EARTH)
    .filter(([ground]) => !["llanura", "lago", "rio"].includes(ground))
    .map(([ground, color]) => ({
      ground,
      color,
      path: terrainOutlines(groundPlaced, size, new Set([ground])).join(" "),
    })),
  [groundPlaced, size])
  const scenery = useMemo(() => groundPlaced.flatMap((cell) =>
    ["lago", "rio", "campo", "mina"].includes(cell.ground) || forts.has(`${cell.q},${cell.r}`)
      ? []
      : ornaments(cell).map((mark, index) => ({
        ...mark,
        key: `${cell.q},${cell.r}-${index}`,
        x: cell.x + mark.x * size / SIZE,
        y: cell.y + mark.y * size / SIZE,
      })),
  ).sort((left, right) => left.y - right.y || left.x - right.x), [groundPlaced, forts, size])
  const sceneryArt = useMemo(() => scenery.map((mark) => (
    <g key={mark.key} transform={`translate(${mark.x} ${mark.y}) scale(${mark.scale * size / SIZE})`}>
      <g transform={`scale(${mark.mirror} 1)`}><OrnamentArt mark={mark} id={boardId} /></g>
    </g>
  )), [scenery, boardId, size])
  const bounds = useMemo(() => measure(extent, size + 6), [extent, size])
  const cellCount = cells.length
  return useMemo(() => ({
    boardId,
    size,
    points,
    placed,
    groundPlaced,
    hidden,
    ghosted,
    extent,
    bounds,
    forts,
    players,
    rivers,
    roads,
    lakes,
    regions,
    territories,
    sceneryArt,
    cellCount,
  }), [
    boardId,
    size,
    points,
    placed,
    groundPlaced,
    hidden,
    ghosted,
    extent,
    bounds,
    forts,
    players,
    rivers,
    roads,
    lakes,
    regions,
    territories,
    sceneryArt,
    cellCount,
  ])
}

export function HexTerrainLayer({
  scene,
  grid,
  showTerritories,
  marks,
  pickRef,
  onHover,
}: {
  scene: TerrainScene
  grid: boolean
  showTerritories: boolean
  marks: Spot[]
  pickRef: RefObject<BoardPick>
  onHover: (cell: OwnedCell | null) => void
}) {
  return (
    <HexTerrain
      boardId={scene.boardId}
      size={scene.size}
      points={scene.points}
      placed={scene.placed}
      groundPlaced={scene.groundPlaced}
      hidden={scene.hidden}
      ghosted={scene.ghosted}
      marks={marks}
      grid={grid}
      showTerritories={showTerritories}
      forts={scene.forts}
      players={scene.players}
      rivers={scene.rivers}
      roads={scene.roads}
      lakes={scene.lakes}
      regions={scene.regions}
      territories={scene.territories}
      sceneryArt={scene.sceneryArt}
      cellCount={scene.cellCount}
      bounds={scene.bounds}
      pickRef={pickRef}
      onHover={onHover}
    />
  )
}

function Bridge({ cell, at }: { cell: Placed; at: Map<string, Placed> }) {
  // Span bank to bank: opposite dry neighbours, never along the channel.
  const banks = STEPS.map(([q, r], index) => {
    const other = at.get(`${cell.q + q},${cell.r + r}`)
    if (!other || other.ground === "rio" || other.ground === "lago") return null
    return { index, other }
  }).filter((item): item is { index: number; other: Placed } => item !== null)
  let start = banks[0]?.other
  let end: Placed | undefined
  for (const left of banks) {
    const right = banks.find((item) => item.index === (left.index + 3) % 6)
    if (right) {
      start = left.other
      end = right.other
      break
    }
  }
  if (!end && banks.length >= 2) {
    let best = 0
    for (const left of banks) {
      for (const right of banks) {
        const gap = Math.min((right.index - left.index + 6) % 6, (left.index - right.index + 6) % 6)
        if (gap > best) {
          best = gap
          start = left.other
          end = right.other
        }
      }
    }
  }
  const angle = start && end
    ? Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI
    : 0
  return (
    <g className="hex-bridge" transform={`rotate(${angle})`}>
      <rect x="-18" y="-4" width="36" height="10" rx="1" fill="#343d32" opacity=".35" />
      <rect x="-18" y="-5" width="36" height="8" rx="1" fill="#b19a6b" stroke="#5e513b" />
      {[-12, -6, 0, 6, 12].map((x) => <path key={x} d={`M${x}-5V3`} stroke="#786447" strokeWidth=".8" />)}
      <path d="M-19-6H19M-19 4H19" stroke="#ddcba0" strokeWidth="1.5" />
    </g>
  )
}

const HexTerrain = memo(function HexTerrain({
  boardId,
  size,
  points,
  placed,
  groundPlaced,
  hidden,
  ghosted,
  marks,
  grid,
  showTerritories,
  forts,
  players,
  rivers,
  roads,
  lakes,
  regions,
  territories,
  sceneryArt,
  cellCount,
  bounds,
  pickRef,
  onHover,
}: {
  boardId: string
  size: number
  points: string
  placed: Placed[]
  groundPlaced: Placed[]
  hidden: PlacedSpot[]
  ghosted: PlacedSpot[]
  marks: Spot[]
  grid: boolean
  showTerritories: boolean
  forts: Set<string>
  players: TerritoryPlayer[]
  rivers: RiverShape[]
  roads: string[]
  lakes: string[]
  regions: { ground: string; color: string; path: string }[]
  territories: TerrainRegion[]
  sceneryArt: ReactNode
  cellCount: number
  bounds: BoardBounds | null
  pickRef: RefObject<BoardPick>
  onHover: (cell: OwnedCell | null) => void
}) {
  const { t } = useI18n()
  const at = useMemo(() => {
    const map = new Map<string, Placed>()
    for (const cell of placed) map.set(`${cell.q},${cell.r}`, cell)
    return map
  }, [placed])
  const playersById = useMemo(
    () => new Map(players.map((player) => [player.player_id, player])),
    [players],
  )
  const faces = useMemo(() => {
    const markedCells = new Set(marks.map((mark) => `${mark.q},${mark.r}`))
    return placed.map((cell) => {
      const key = `${cell.q},${cell.r}`
      const fort = forts.has(key)
      const owner = cell.owner_id ? playersById.get(cell.owner_id) : undefined
      const name = [
        t(GROUND_LABEL[cell.ground] ?? "groundPlain"),
        ...(cell.road ? [t("mapRoad")] : []),
        ...(cell.bridge ? [t("mapBridge")] : []),
        ...(owner ? [t("territoryOwner", { player: owner.label })] : []),
      ].join(" · ")
      const effect = cell.road || cell.bridge
        ? t(GROUND_TIP_ON_ROAD[cell.ground] ?? "groundTipRoadClear")
        : t(GROUND_TIP[cell.ground] ?? "groundTipPlain")
      return (
        <polygon
          key={key}
          data-hex={key}
          points={points}
          transform={`translate(${cell.x} ${cell.y})`}
          className={`hex-edge${markedCells.has(key) ? " is-placeable" : ""}${fort ? " is-fort" : ""}`}
          style={{ strokeWidth: size / SIZE * (fort ? 1.6 : .45) }}
          onMouseEnter={() => onHover(cell)}
          onMouseLeave={(event) => {
            const next = event.relatedTarget
            if (next instanceof Element && next.closest(".hex-token-hit")) return
            onHover(null)
          }}
          onClick={() => {
            if (pickRef.current.onPaint) return
            pickRef.current.onCellClick?.(cell)
          }}
          onPointerDown={(event) => {
            if (!pickRef.current.onPaint) return
            event.preventDefault()
            pickRef.current.beginPaint(cell)
          }}
        >
          <title>{`${name}. ${effect}`}</title>
        </polygon>
      )
    })
  }, [placed, marks, forts, points, size, onHover, t, playersById, pickRef])
  if (!bounds) return null
  const { minX, minY, width, height } = bounds
  return (
    <>
      <defs>
        {territories.map((region, index) => (
          <clipPath key={region.owner_id} id={`${boardId}-territory-${index}`}>
            <path d={region.clip} clipRule="evenodd" />
          </clipPath>
        ))}
        <clipPath id={`${boardId}-outline`}>
          {placed.map((cell) => (
            <polygon key={`${cell.q},${cell.r}`} points={points} transform={`translate(${cell.x} ${cell.y})`} />
          ))}
        </clipPath>
        <clipPath id={`${boardId}-water-clip`}>
          <path d={lakes.join(" ")} clipRule="evenodd" />
          {rivers.map((river, index) => <path key={index} d={river.channel} />)}
        </clipPath>
      </defs>
      <g className="hex-fog">
        {hidden.map((cell) => (
          <polygon key={`${cell.q},${cell.r}`} points={points} transform={`translate(${cell.x} ${cell.y})`}>
            <title>{t("unknownTerrain")}</title>
          </polygon>
        ))}
      </g>
      <g clipPath={`url(#${boardId}-outline)`} className="hex-ink">
        <rect x={minX} y={minY} width={width} height={height} fill={EARTH.llanura} />
        <g filter={`url(#${boardId}-blend)`}>
          {regions.map((region) => <path key={region.ground} d={region.path} fill={region.color} fillRule="evenodd" />)}
        </g>
        <g filter={`url(#${boardId}-blend)`}>
          {groundPlaced.map((cell) => (
            <g key={`${cell.q},${cell.r}`} transform={`translate(${cell.x} ${cell.y})`}>
              <ellipse rx={size * 1.3} ry={size * .7} fill={noise(cell.q, cell.r, 17) > .5 ? "#8b8a56" : "#ebd9a8"} opacity=".13"
                transform={`rotate(${noise(cell.q, cell.r, 18) * 180})`} />
            </g>
          ))}
        </g>
        <rect x={minX} y={minY} width={width} height={height} fill={`url(#${boardId}-paper)`} />
        <g fill="#8d9567" stroke="#8d9567" strokeWidth={size * .35} filter={`url(#${boardId}-blend)`}>
          <path d={lakes.join(" ")} fillRule="evenodd" />
          {rivers.map((river, index) => <path key={index} d={river.banks} />)}
        </g>
        <g fill="#b5aa7f" stroke="#756f4c" strokeWidth={size * .045}>
          <path d={lakes.join(" ")} fillRule="evenodd" strokeWidth={size * .14} />
          {rivers.map((river, index) => <path key={index} d={river.banks} />)}
        </g>
        <g clipPath={`url(#${boardId}-water-clip)`}>
          <rect x={minX} y={minY} width={width} height={height} fill={`url(#${boardId}-water)`} />
          {rivers.map((river, index) => <path key={index} d={river.current} fill="#599196" opacity=".18" filter={`url(#${boardId}-blend)`} />)}
          <rect x={minX} y={minY} width={width} height={height} fill={`url(#${boardId}-ripples)`} />
        </g>
        {showTerritories ? territories.map((region, index) => (
          <g key={region.owner_id} className="hex-territory" clipPath={`url(#${boardId}-territory-${index})`}>
            <path d={region.outline} fill={region.player.color} fillRule="evenodd" opacity=".19" />
            <path d={region.outline} fill="none" stroke={region.player.color} strokeWidth={size * .24} opacity=".13" />
            <path d={region.outline} fill="none" stroke={region.player.color} strokeWidth={size * .055} opacity=".8" />
          </g>
        )) : null}
        <g filter={cellCount <= 547 ? `url(#${boardId}-grain)` : undefined}>
          {sceneryArt}
        </g>
        {placed.filter((cell) => cell.ground === "rio").map((cell) => (
          <g key={`stones-${cell.q},${cell.r}`} transform={`translate(${cell.x} ${cell.y}) scale(${size / SIZE})`} opacity=".55">
            <ellipse cx="11" cy="8" rx="1.5" ry=".8" fill="#c4c4a7" />
            <ellipse cx="-10" cy="-11" rx="1" ry=".6" fill="#d1c7a1" />
          </g>
        ))}
        <g className="hex-roads" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={roads.join(" ")} stroke="#696147" strokeWidth={size * .14} opacity=".8" />
          <path d={roads.join(" ")} stroke="#d0b982" strokeWidth={size * .075} />
          <path d={roads.join(" ")} stroke="#ede0b2" strokeWidth={size * .018} opacity=".7" />
        </g>
        {placed.map((cell) => {
          const owner = cell.owner_id ? playersById.get(cell.owner_id) : undefined
          const key = `${cell.q},${cell.r}`
          return (
            <g key={key} transform={`translate(${cell.x} ${cell.y}) scale(${size / SIZE})`}>
              {cell.ground === "campo" ? <Fields /> : null}
              {cell.ground === "mina" ? <use href={`#${boardId}-mine`} x="-17" y="-20" width="34" height="26" /> : null}
              {cell.bridge ? <Bridge cell={cell} at={at} /> : null}
              {forts.has(key) ? <use href={`#${boardId}-keep`} x="-20" y="-29" width="40" height="38" /> : null}
              {forts.has(key) && owner?.color ? (
                <g className="hex-banner">
                  <path d="M9-18V-36" stroke="#504832" strokeWidth="1.2" />
                  <path d="M9-36L22-33L9-29Z" fill={owner.color} stroke="#eee0b7" strokeWidth=".55" />
                </g>
              ) : null}
            </g>
          )
        })}
      </g>
      <g className={grid ? undefined : "hex-grid-hidden"}>
        {ghosted.map((cell) => (
          <polygon
            key={`ghost-${cell.q},${cell.r}`}
            data-hex={`${cell.q},${cell.r}`}
            points={points}
            transform={`translate(${cell.x} ${cell.y})`}
            className="hex-edge hex-ghost"
            style={{ strokeWidth: size / SIZE * .45 }}
            onPointerDown={(event) => {
              if (!pickRef.current.onPaint) return
              event.preventDefault()
              pickRef.current.beginPaint(cell)
            }}
          >
            <title>{t("editorAddHex")}</title>
          </polygon>
        ))}
        {faces}
      </g>
    </>
  )
})
