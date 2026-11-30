import { ApiError, readInt, request } from "./http"

export type Overview = {
  players: number
  playing: number
  campaigns: number
  campaigns_live: number
  campaigns_preparing: number
  campaigns_finished: number
  maps: number
}

const CEILING = 1_000_000_000

export async function loadOverview(): Promise<Overview> {
  const board = readOverview(
    await request("/api/overview", { method: "GET", credentials: "omit" }),
  )
  if (!board) {
    throw new ApiError(200, {})
  }
  return board
}

export function readOverview(value: unknown): Overview | null {
  if (!value || typeof value !== "object") {
    return null
  }
  const record = value as Record<string, unknown>
  const players = readInt(record.players, 0, CEILING)
  const playing = readInt(record.playing, 0, CEILING)
  const campaigns = readInt(record.campaigns, 0, CEILING)
  const campaignsLive = readInt(record.campaigns_live, 0, CEILING)
  const campaignsPreparing = readInt(record.campaigns_preparing, 0, CEILING)
  const campaignsFinished = readInt(record.campaigns_finished, 0, CEILING)
  const maps = readInt(record.maps, 0, CEILING)
  if (
    players === null ||
    playing === null ||
    campaigns === null ||
    campaignsLive === null ||
    campaignsPreparing === null ||
    campaignsFinished === null ||
    maps === null
  ) {
    return null
  }
  return {
    players,
    playing,
    campaigns,
    campaigns_live: campaignsLive,
    campaigns_preparing: campaignsPreparing,
    campaigns_finished: campaignsFinished,
    maps,
  }
}

export async function openOverviewStream(
  onBoard: (board: Overview) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch("/api/overview/stream", {
    method: "GET",
    credentials: "omit",
    cache: "no-store",
    headers: { Accept: "text/event-stream" },
    signal,
  })
  if (!response.ok || !response.body) {
    throw new ApiError(response.status, {})
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  while (!signal.aborted) {
    const { done, value } = await reader.read()
    if (done) {
      return
    }
    buffer += decoder.decode(value, { stream: true })
    let split = buffer.indexOf("\n\n")
    while (split >= 0) {
      const frame = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      const data = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(line.indexOf(":") + 1).trim())
        .join("\n")
      if (data) {
        try {
          const board = readOverview(JSON.parse(data) as unknown)
          if (board) {
            onBoard(board)
          }
        } catch {
          // A partial or foreign frame is skipped. The next snapshot replaces it.
        }
      }
      split = buffer.indexOf("\n\n")
    }
  }
}
