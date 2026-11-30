import { useEffect, useRef, useState } from "react"

import { ApiError, getCampaign, leaveCampaign as postLeave } from "../api"
import { Banner } from "../form"
import { useI18n } from "../i18n/language"
import { presentError } from "../presentError"

export function LeaveCampaign({
  id,
  name,
  disabled,
  onLeft,
}: {
  id: string
  name: string
  disabled: boolean
  onLeft: () => void
}) {
  const { t } = useI18n()
  const mounted = useRef(true)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  function close() {
    if (pending) return
    setOpen(false)
    setErrors({})
  }

  async function confirmLeave() {
    if (pending || disabled) return
    setPending(true)
    setErrors({})
    try {
      let revision = (await getCampaign(id)).revision
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await postLeave(id, revision)
          if (mounted.current) setOpen(false)
          onLeft()
          return
        } catch (error: unknown) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 1) throw error
          const fresh = await getCampaign(id)
          if (fresh.revision === revision) throw error
          revision = fresh.revision
        }
      }
    } catch (error: unknown) {
      if (mounted.current) setErrors(presentError(error, "leaveCampaignFailed"))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="campaign-leave"
        disabled={disabled || pending}
        onClick={() => {
          setErrors({})
          setOpen(true)
        }}
      >
        {pending ? t("leavingCampaign") : t("leaveCampaign")}
      </button>
      {open ? (
        <div className="scrap-modal" role="dialog" aria-modal="true" aria-labelledby="leave-title">
          <div className="scrap-modal-panel">
            <h2 id="leave-title">{t("leaveCampaignTitle")}</h2>
            <p>{t("leaveCampaignPrompt", { name })}</p>
            <Banner errors={errors} />
            <div className="scrap-modal-actions">
              <button type="button" className="button-quiet" disabled={pending} onClick={close} autoFocus>
                {t("leaveCampaignCancel")}
              </button>
              <button
                type="button"
                className="campaign-leave"
                disabled={pending}
                onClick={() => {
                  void confirmLeave()
                }}
              >
                {pending ? t("leavingCampaign") : t("leaveCampaignConfirm")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
