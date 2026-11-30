import { isPhase, type CampaignDetail, type CampaignPhase } from "./campaignTypes"
import { ALIAS, ApiError, csrfHeaders, readInt, request } from "./http"
import { readDetailCampaign } from "./readCampaign"

export type PlayerSuggestion = { alias: string }

export async function searchPlayers(query: string): Promise<PlayerSuggestion[]> {
  const data = await request(`/api/players?q=${encodeURIComponent(query)}`, { method: "GET" })
  if (!Array.isArray(data) || data.length > 20) {
    throw new ApiError(200, {})
  }
  const rows: PlayerSuggestion[] = []
  for (const item of data) {
    if (!item || typeof item !== "object" || !("alias" in item) || typeof item.alias !== "string") {
      throw new ApiError(200, {})
    }
    if (!ALIAS.test(item.alias)) {
      throw new ApiError(200, {})
    }
    rows.push({ alias: item.alias })
  }
  return rows
}

export async function inviteCampaignPlayer(
  id: string,
  revision: number,
  alias: string,
): Promise<CampaignDetail> {
  const campaign = readDetailCampaign(
    await request(`/api/campaigns/${encodeURIComponent(id)}/invitations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders() },
      body: JSON.stringify({ revision, alias }),
    }),
  )
  if (!campaign) throw new ApiError(200, {})
  return campaign
}

export type InvitationStatus = "pending" | "accepted" | "declined" | "revoked"

export type CampaignInvitation = {
  id: string
  alias: string
  status: InvitationStatus
  kind?: "alias" | "link"
}

export async function listCampaignInvitations(id: string): Promise<CampaignInvitation[]> {
  const data = await request(`/api/campaigns/${encodeURIComponent(id)}/invitations`, { method: "GET" })
  if (!Array.isArray(data)) return []
  const rows: CampaignInvitation[] = []
  for (const item of data) {
    if (!item || typeof item !== "object") continue
    const row = item as Record<string, unknown>
    const status = row.status
    if (
      typeof row.id !== "string" ||
      typeof row.alias !== "string" ||
      (status !== "pending" && status !== "accepted" && status !== "declined" && status !== "revoked")
    ) {
      continue
    }
    rows.push({
      id: row.id,
      alias: row.alias,
      status,
      kind: row.kind === "link" ? "link" : "alias",
    })
  }
  return rows
}

export async function revokeCampaignInvitation(id: string, invitationId: string): Promise<void> {
  await request(
    `/api/campaigns/${encodeURIComponent(id)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
    { method: "POST", headers: csrfHeaders() },
  )
}

export async function resendCampaignInvitation(id: string, invitationId: string): Promise<void> {
  await request(
    `/api/campaigns/${encodeURIComponent(id)}/invitations/${encodeURIComponent(invitationId)}/resend`,
    { method: "POST", headers: csrfHeaders() },
  )
}

export async function declineCampaignInvitation(id: string): Promise<void> {
  await request(`/api/campaigns/${encodeURIComponent(id)}/invitations/decline`, {
    method: "POST",
    headers: csrfHeaders(),
  })
}

export async function joinCampaign(id: string, revision: number): Promise<CampaignDetail> {
  const campaign = readDetailCampaign(
    await request(`/api/campaigns/${encodeURIComponent(id)}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders() },
      body: JSON.stringify({ revision }),
    }),
  )
  if (!campaign) throw new ApiError(200, {})
  return campaign
}

export async function createCampaignLink(id: string): Promise<{ token: string; id: string }> {
  const data = await request(`/api/campaigns/${encodeURIComponent(id)}/links`, {
    method: "POST",
    headers: csrfHeaders(),
  })
  if (!data || typeof data !== "object" || !("token" in data) || !("id" in data)) {
    throw new ApiError(201, {})
  }
  const token = (data as { token: unknown }).token
  const invitationId = (data as { id: unknown }).id
  if (typeof token !== "string" || token.length === 0 || token.length > 128) throw new ApiError(201, {})
  if (typeof invitationId !== "string" || invitationId.length === 0 || invitationId.length > 32) {
    throw new ApiError(201, {})
  }
  return { token, id: invitationId }
}

export type ReceivedInvitation = {
  id: string
  name: string
  revision: number
}

export async function listReceivedInvitations(): Promise<ReceivedInvitation[]> {
  const data = await request("/api/invitations", { method: "GET" })
  if (!Array.isArray(data) || data.length > 100) throw new ApiError(200, {})
  const rows: ReceivedInvitation[] = []
  for (const item of data) {
    const row = readReceived(item)
    if (row) rows.push(row)
  }
  return rows
}

export type InvitationPreview = {
  id: string
  name: string
  phase: CampaignPhase
  seats: number
  occupied: number
  revision: number
  joined: boolean
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const data = await request(`/api/invitations/${encodeURIComponent(token)}`, { method: "GET" })
  const preview = readPreview(data)
  if (!preview) throw new ApiError(200, {})
  return preview
}

export async function acceptInvitation(token: string, revision: number): Promise<CampaignDetail> {
  const campaign = readDetailCampaign(
    await request(`/api/invitations/${encodeURIComponent(token)}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders() },
      body: JSON.stringify({ revision }),
    }),
  )
  if (!campaign) throw new ApiError(200, {})
  return campaign
}

function readReceived(value: unknown): ReceivedInvitation | null {
  if (!value || typeof value !== "object") return null
  const row = value as Record<string, unknown>
  const revision = readInt(row.revision, 1, 1_000_000_000)
  if (
    typeof row.id !== "string" ||
    row.id.length === 0 ||
    row.id.length > 64 ||
    typeof row.name !== "string" ||
    row.name.length === 0 ||
    row.name.length > 120 ||
    revision === null
  ) {
    return null
  }
  return { id: row.id, name: row.name, revision }
}

function readPreview(value: unknown): InvitationPreview | null {
  if (!value || typeof value !== "object") return null
  const row = value as Record<string, unknown>
  const revision = readInt(row.revision, 1, 1_000_000_000)
  const seats = readInt(row.seats, 2, 4)
  const occupied = readInt(row.occupied, 0, 4)
  if (
    typeof row.id !== "string" ||
    row.id.length === 0 ||
    row.id.length > 64 ||
    typeof row.name !== "string" ||
    row.name.length === 0 ||
    row.name.length > 120 ||
    !isPhase(row.phase) ||
    revision === null ||
    seats === null ||
    occupied === null ||
    typeof row.joined !== "boolean"
  ) {
    return null
  }
  return {
    id: row.id,
    name: row.name,
    phase: row.phase,
    seats,
    occupied,
    revision,
    joined: row.joined,
  }
}
