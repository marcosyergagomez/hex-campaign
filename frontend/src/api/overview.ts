import { ApiError, readInt, request } from "./http"

export type Overview = {
  players: number
  players_online: number
  campaigns: number
  campaigns_live: number
  campaigns_preparing: number
  campaigns_finished: number
  maps: number
}

const CEILING = 1_000_000_000

export async function loadOverview(): Promise<Overview> {
  const board = readOverview(await request("/api/overview", { method: "GET" }))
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
  const playersOnline = readInt(record.players_online, 0, CEILING)
  const campaigns = readInt(record.campaigns, 0, CEILING)
  const campaignsLive = readInt(record.campaigns_live, 0, CEILING)
  const campaignsPreparing = readInt(record.campaigns_preparing, 0, CEILING)
  const campaignsFinished = readInt(record.campaigns_finished, 0, CEILING)
  const maps = readInt(record.maps, 0, CEILING)
  if (
    players === null ||
    playersOnline === null ||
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
    players_online: playersOnline,
    campaigns,
    campaigns_live: campaignsLive,
    campaigns_preparing: campaignsPreparing,
    campaigns_finished: campaignsFinished,
    maps,
  }
}
