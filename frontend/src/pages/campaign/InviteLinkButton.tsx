import { useEffect, useRef, useState } from "react"

import { createCampaignLink } from "../../api"
import { useI18n } from "../../i18n/language"
import { presentError } from "../../presentError"
import { invitationUrl } from "./invitationTarget"

async function copyText(value: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function InviteLinkButton({
  campaignId,
  disabled = false,
  revokedId = null,
}: {
  campaignId: string
  disabled?: boolean
  revokedId?: string | null
}) {
  const { t, text } = useI18n()
  const mounted = useRef(true)
  const [pending, setPending] = useState(false)
  const [linkId, setLinkId] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    setLinkId(null)
    setUrl(null)
    setCopied(false)
    setErrors({})
  }, [campaignId])

  useEffect(() => {
    if (!revokedId || revokedId !== linkId) return
    setLinkId(null)
    setUrl(null)
    setCopied(false)
  }, [revokedId, linkId])

  async function publish() {
    if (pending || disabled) return
    setPending(true)
    setErrors({})
    setCopied(false)
    try {
      const created = await createCampaignLink(campaignId)
      const link = invitationUrl(created.token)
      const wrote = await copyText(link)
      if (!mounted.current) return
      setLinkId(created.id)
      setUrl(link)
      setCopied(wrote)
    } catch (error: unknown) {
      if (mounted.current) setErrors(presentError(error, "inviteLinkFailed"))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  async function copyAgain() {
    if (!url || pending) return
    setCopied(await copyText(url))
  }

  return (
    <div className="invite-link">
      <p className="quiet">{t("inviteLinkHint")}</p>
      <div className="invite-link-actions">
        <button type="button" disabled={disabled || pending} onClick={() => { void publish() }}>
          {pending ? t("inviteLinkCreating") : t("inviteLinkCreate")}
        </button>
        {url ? (
          <button type="button" className="button-quiet" disabled={pending} onClick={() => { void copyAgain() }}>
            {t("inviteLinkCopy")}
          </button>
        ) : null}
      </div>
      {url ? (
        <label className="field">
          <span className="label-text">{t("inviteLink")}</span>
          <input readOnly value={url} spellCheck={false} onFocus={(event) => event.currentTarget.select()} />
        </label>
      ) : null}
      {copied ? <p className="quiet" role="status">{t("inviteLinkCopied")}</p> : null}
      {Object.keys(errors).length > 0 ? (
        <p className="banner" role="alert">
          {Object.values(errors).flat().map(text).join(" ")}
        </p>
      ) : null}
    </div>
  )
}
