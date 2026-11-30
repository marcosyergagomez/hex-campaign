import { useEffect, useRef, useState } from "react"

import {
  listCampaignInvitations,
  resendCampaignInvitation,
  revokeCampaignInvitation,
  type CampaignInvitation,
  type InvitationStatus,
} from "../../api"
import type { MessageKey } from "../../i18n/catalog"
import { useI18n } from "../../i18n/language"
import { presentError } from "../../presentError"

const STATUS_KEY: Record<InvitationStatus, MessageKey> = {
  pending: "inviteStatusPending",
  accepted: "inviteStatusAccepted",
  declined: "inviteStatusDeclined",
  revoked: "inviteStatusRevoked",
}

export function PendingInvitations({
  campaignId,
  disabled = false,
  onRevoke,
}: {
  campaignId: string
  disabled?: boolean
  onRevoke?: (invitationId: string) => void
}) {
  const { t, text } = useI18n()
  const mounted = useRef(true)
  const ticket = useRef(0)
  const [rows, setRows] = useState<CampaignInvitation[] | null>(null)
  const [acting, setActing] = useState<string | null>(null)
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const mine = ++ticket.current
    let active = true
    setRows(null)
    setNotice(null)
    setErrors({})
    setActing(null)
    listCampaignInvitations(campaignId)
      .then((found) => {
        if (!active || mine !== ticket.current) return
        setRows(found)
        setErrors({})
      })
      .catch((error: unknown) => {
        if (active && mine === ticket.current) setErrors(presentError(error, "inviteListFailed"))
      })
    return () => {
      active = false
    }
  }, [campaignId])

  async function act(invitationId: string, kind: "resend" | "revoke") {
    if (acting || disabled) return
    const mine = ticket.current
    const id = campaignId
    setActing(invitationId)
    setErrors({})
    setNotice(null)
    try {
      if (kind === "revoke") await revokeCampaignInvitation(id, invitationId)
      else await resendCampaignInvitation(id, invitationId)
      if (kind === "revoke") onRevoke?.(invitationId)
      const next = await listCampaignInvitations(id)
      if (!mounted.current || mine !== ticket.current) return
      setRows(next)
      if (kind === "resend") setNotice("inviteResent")
    } catch (error: unknown) {
      if (mounted.current && mine === ticket.current) {
        setErrors(presentError(error, kind === "revoke" ? "inviteRevokeFailed" : "inviteResendFailed"))
      }
    } finally {
      if (mounted.current && mine === ticket.current) setActing(null)
    }
  }

  const quiet = rows !== null && rows.length === 0 && Object.keys(errors).length === 0 && notice === null
  if (rows === null && Object.keys(errors).length === 0) return null
  if (quiet) return null

  return (
    <div className="pending-invites">
      {notice ? <p className="quiet" role="status">{t(notice)}</p> : null}
      {Object.keys(errors).length > 0 ? (
        <p className="banner" role="alert">
          {Object.values(errors).flat().map(text).join(" ")}
        </p>
      ) : null}
      {rows && rows.length > 0 ? (
        <ul className="invite-status">
          {rows.map((row) => (
            <li key={row.id}>
              <span>
                <strong>{row.kind === "link" ? t("inviteLink") : row.alias}</strong>
                {" · "}
                {t(STATUS_KEY[row.status])}
              </span>
              {row.status === "pending" ? (
                <span className="invite-status-actions">
                  {row.kind === "link" ? null : (
                    <button
                      type="button"
                      className="button-quiet"
                      disabled={disabled || acting !== null}
                      onClick={() => { void act(row.id, "resend") }}
                    >
                      {t("inviteResend")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button-quiet"
                    disabled={disabled || acting !== null}
                    onClick={() => { void act(row.id, "revoke") }}
                  >
                    {t("inviteRevoke")}
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
