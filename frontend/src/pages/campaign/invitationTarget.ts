const CAMPAIGN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const INVITATION_QUERY = "invitacion"

export type InvitationTarget =
  | { kind: "id"; id: string }
  | { kind: "token"; token: string }

export function invitationUrl(token: string): string {
  const url = new URL("/campanas", window.location.origin)
  url.searchParams.set(INVITATION_QUERY, token)
  return url.toString()
}

/** A campaign id is a UUID. A link token, or a URL that carries one, is the other kind. */
export function readInvitationTarget(value: string): InvitationTarget | null {
  const text = value.trim()
  if (text.length === 0 || text.length > 500) return null
  if (CAMPAIGN_ID.test(text)) return { kind: "id", id: text.toLowerCase() }
  try {
    const url = new URL(text)
    const token = url.searchParams.get(INVITATION_QUERY)
    if (token && token.length > 0 && token.length <= 128 && !/\s/.test(token)) {
      return { kind: "token", token }
    }
    const parts = url.pathname.split("/").filter((part) => part.length > 0)
    const last = parts[parts.length - 1] ?? ""
    if (CAMPAIGN_ID.test(last)) return { kind: "id", id: last.toLowerCase() }
    return null
  } catch {
    if (/[\s/?#]/.test(text) || text.length > 128) return null
    return { kind: "token", token: text }
  }
}
