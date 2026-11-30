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
}: {
  campaignId: string
  disabled?: boolean
}) {
  const { t, text } = useI18n()
  const mounted = useRef(true)
  const [rows, setRows] = useState<CampaignInvitation[] | null>(null)
  const [acting, setActing] = useState<string | null>(null)
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  useEffect(() => {
    mounted.current = true
    let current = true
    listCampaignInvitations(campaignId)
      .then((found) => {
        if (!current) return
        setRows(found)
        setErrors({})
      })
      .catch((error: unknown) => {
        if (current) setErrors(presentError(error, "inviteListFailed"))
      })
    return () => {
      current = false
      mounted.current = false
    }
  }, [campaignId])

  async function act(invitationId: string, kind: "resend" | "revoke") {
    if (acting || disabled) return
    setActing(invitationId)
    setErrors({})
    setNotice(null)
    try {
      if (kind === "revoke") await revokeCampaignInvitation(campaignId, invitationId)
      else await resendCampaignInvitation(campaignId, invitationId)
      const next = await listCampaignInvitations(campaignId)
      if (!mounted.current) return
      setRows(next)
      if (kind === "resend") setNotice("inviteResent")
    } catch (error: unknown) {
      if (mounted.current) {
        setErrors(presentError(error, kind === "revoke" ? "inviteRevokeFailed" : "inviteResendFailed"))
      }
    } finally {
      if (mounted.current) setActing(null)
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
                <strong>{row.alias}</strong>
                {" · "}
                {t(STATUS_KEY[row.status])}
              </span>
              {row.status === "pending" ? (
                <span className="invite-status-actions">
                  <button
                    type="button"
                    className="button-quiet"
                    disabled={disabled || acting !== null}
                    onClick={() => { void act(row.id, "resend") }}
                  >
                    {t("inviteResend")}
                  </button>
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
