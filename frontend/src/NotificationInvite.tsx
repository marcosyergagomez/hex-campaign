import { useEffect, useRef } from "react"

import {
  ApiError,
  declineCampaignInvitation,
  joinCampaign,
  listReceivedInvitations,
  markNotificationRead,
} from "./api"
import { useI18n } from "./i18n/language"
import { presentError } from "./presentError"

type Props = {
  campaignId: string
  revision: number
  noteId: string
  unread: boolean
  pending: boolean
  onPending: (value: boolean) => void
  onRefresh: () => Promise<void>
  onError: (errors: Record<string, string[]>) => void
  onClose: () => void
  onOpen: (campaignId: string) => void
}

export function NotificationInvite({
  campaignId,
  revision,
  noteId,
  unread,
  pending,
  onPending,
  onRefresh,
  onError,
  onClose,
  onOpen,
}: Props) {
  const { t } = useI18n()
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function accept() {
    if (pending) return
    onPending(true)
    onError({})
    try {
      let current = revision
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await joinCampaign(campaignId, current)
          break
        } catch (error: unknown) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 1) throw error
          const rows = await listReceivedInvitations()
          const found = rows.find((item) => item.id.toLowerCase() === campaignId.toLowerCase())
          if (!found || found.revision === current) throw error
          current = found.revision
        }
      }
      if (unread) {
        try {
          await markNotificationRead(noteId)
        } catch {
          // The seat is already taken; failing to mark the note must not hide that.
        }
      }
      try {
        await onRefresh()
      } catch {
        // Same as above: the player is in the campaign even if the tray fails to reload.
      }
      if (!mounted.current) return
      onClose()
      onOpen(campaignId)
    } catch (error: unknown) {
      if (mounted.current) onError(presentError(error, "inviteAcceptFailed"))
    } finally {
      if (mounted.current) onPending(false)
    }
  }

  async function decline() {
    if (pending) return
    onPending(true)
    onError({})
    try {
      await declineCampaignInvitation(campaignId)
      await onRefresh()
    } catch (error: unknown) {
      if (mounted.current) onError(presentError(error, "inviteDeclineFailed"))
    } finally {
      if (mounted.current) onPending(false)
    }
  }

  if (!unread) return null

  return (
    <>
      <button type="button" disabled={pending} onClick={() => { void accept() }}>
        {t("inviteAccept")}
      </button>
      <button type="button" className="button-quiet" disabled={pending} onClick={() => { void decline() }}>
        {t("inviteDecline")}
      </button>
    </>
  )
}
