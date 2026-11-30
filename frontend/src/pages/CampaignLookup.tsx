import { useCallback, useEffect, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"

import {
  acceptInvitation,
  ApiError,
  declineCampaignInvitation,
  joinCampaign,
  listReceivedInvitations,
  previewInvitation,
  type CampaignDetail,
  type InvitationPreview,
} from "../api"
import { clientNotice } from "../i18n/catalog"
import { useI18n } from "../i18n/language"
import { presentError } from "../presentError"
import { INVITATION_QUERY, readInvitationTarget } from "./campaign/invitationTarget"
import { PHASE_KEYS, statusKey } from "./campaign/phase"

type Hit =
  | { kind: "invite"; id: string; name: string; revision: number }
  | { kind: "link"; token: string; preview: InvitationPreview }

export function CampaignLookup() {
  const { t, text } = useI18n()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const fromLink = params.get(INVITATION_QUERY) ?? ""
  const mounted = useRef(true)
  const request = useRef(0)
  const [query, setQuery] = useState(fromLink)
  const [pending, setPending] = useState(false)
  const [hit, setHit] = useState<Hit | null>(null)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const lookup = useCallback(async (raw: string) => {
    const stamp = ++request.current
    const current = () => mounted.current && stamp === request.current
    const trimmed = raw.trim()
    if (trimmed.length === 0) {
      setHit(null)
      setErrors({ form: [clientNotice("lookupCampaignEmpty")] })
      return
    }
    const target = readInvitationTarget(trimmed)
    if (!target) {
      setHit(null)
      setErrors({ form: [clientNotice("invitationInvalid")] })
      return
    }
    setHit(null)
    setPending(true)
    setErrors({})
    try {
      if (target.kind === "id") {
        const rows = await listReceivedInvitations()
        if (!current()) return
        const found = rows.find((row) => row.id.toLowerCase() === target.id)
        if (!found) {
          setHit(null)
          setErrors({ form: [clientNotice("campaignNotFound")] })
          return
        }
        setHit({ kind: "invite", id: found.id, name: found.name, revision: found.revision })
        return
      }
      const preview = await previewInvitation(target.token)
      if (!current()) return
      setHit({ kind: "link", token: target.token, preview })
    } catch (error: unknown) {
      if (!current()) return
      setHit(null)
      const fallback = target.kind === "id" ? "campaignNotFound" : "invitationInvalid"
      setErrors(presentError(error, fallback))
    } finally {
      if (current()) setPending(false)
    }
  }, [])

  useEffect(() => {
    setQuery(fromLink)
    if (fromLink.length === 0) return
    void lookup(fromLink)
  }, [fromLink, lookup])

  async function acceptInvite(row: Extract<Hit, { kind: "invite" }>) {
    if (pending) return
    setPending(true)
    setErrors({})
    try {
      let revision = row.revision
      let campaign: CampaignDetail | null = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          campaign = await joinCampaign(row.id, revision)
          break
        } catch (error: unknown) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 1) throw error
          const rows = await listReceivedInvitations()
          const found = rows.find((item) => item.id.toLowerCase() === row.id.toLowerCase())
          if (!found || found.revision === revision) throw error
          revision = found.revision
        }
      }
      if (!campaign) return
      if (mounted.current) navigate(`/campanas/${campaign.id}`)
    } catch (error: unknown) {
      if (mounted.current) setErrors(presentError(error, "inviteAcceptFailed"))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  async function declineInvite(id: string) {
    if (pending) return
    setPending(true)
    setErrors({})
    try {
      await declineCampaignInvitation(id)
      if (!mounted.current) return
      setHit(null)
    } catch (error: unknown) {
      if (mounted.current) setErrors(presentError(error, "inviteDeclineFailed"))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  async function takeSeat(row: Extract<Hit, { kind: "link" }>) {
    if (pending) return
    setPending(true)
    setErrors({})
    try {
      let revision = row.preview.revision
      let campaign: CampaignDetail | null = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          campaign = await acceptInvitation(row.token, revision)
          break
        } catch (error: unknown) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 1) throw error
          const preview = await previewInvitation(row.token)
          if (preview.revision === revision) throw error
          revision = preview.revision
        }
      }
      if (!campaign) return
      if (mounted.current) navigate(`/campanas/${campaign.id}`)
    } catch (error: unknown) {
      if (mounted.current) setErrors(presentError(error, "inviteAcceptFailed"))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  const preview = hit?.kind === "link" ? hit.preview : null
  const openSeat = Boolean(
    preview && preview.phase === "recruiting" && preview.occupied < preview.seats && !preview.joined,
  )

  return (
    <form
      className="campaign-lookup"
      onSubmit={(event) => {
        event.preventDefault()
        void lookup(query)
      }}
    >
      <div>
        <p className="mark">{t("lookupCampaign")}</p>
        <p className="quiet">{t("lookupCampaignHint")}</p>
      </div>
      <label className="field" htmlFor="campaign-lookup">
        <span className="label-text">{t("lookupCampaignId")}</span>
        <input
          id="campaign-lookup"
          value={query}
          autoComplete="off"
          spellCheck={false}
          disabled={pending}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="campaign-lookup-actions">
        <button type="submit" disabled={pending || query.trim().length === 0}>
          {pending ? t("lookupCampaignSearching") : t("lookupCampaignSearch")}
        </button>
      </div>
      {Object.keys(errors).length > 0 ? (
        <p className="banner" role="alert">
          {Object.values(errors).flat().map(text).join(" ")}
        </p>
      ) : null}
      {hit?.kind === "invite" ? (
        <div className="campaign-lookup-result">
          <strong>{hit.name}</strong>
          <div className="campaign-lookup-actions">
            <button type="button" disabled={pending} onClick={() => { void acceptInvite(hit) }}>
              {t("inviteAccept")}
            </button>
            <button
              type="button"
              className="button-quiet"
              disabled={pending}
              onClick={() => { void declineInvite(hit.id) }}
            >
              {t("inviteDecline")}
            </button>
          </div>
        </div>
      ) : null}
      {hit?.kind === "link" ? (
        <div className="campaign-lookup-result">
          <strong>{hit.preview.name}</strong>
          <p className="quiet">
            {t(statusKey(hit.preview.phase))}
            {hit.preview.phase !== "finished" ? ` · ${t(PHASE_KEYS[hit.preview.phase])}` : ""}
            {" · "}
            {t("lookupCampaignSeats", {
              occupied: String(hit.preview.occupied),
              seats: String(hit.preview.seats),
            })}
          </p>
          {hit.preview.joined ? (
            <Link className="button-link" to={`/campanas/${hit.preview.id}`}>{t("openCampaign")}</Link>
          ) : null}
          {openSeat ? (
            <button type="button" disabled={pending} onClick={() => { void takeSeat(hit) }}>
              {t("lookupCampaignJoin")}
            </button>
          ) : null}
          {!hit.preview.joined && !openSeat ? (
            <p className="quiet">{t(hit.preview.phase === "recruiting" ? "seatFull" : "phaseInvalid")}</p>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}
