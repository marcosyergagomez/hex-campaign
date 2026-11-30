import { useEffect, useState } from "react"

import { loadOverview, openOverviewStream, type Overview } from "./api"
import type { MessageKey } from "./i18n/catalog"
import { useI18n } from "./i18n/language"

const HEADLINE: readonly { key: MessageKey; field: keyof Overview }[] = [
  { key: "overviewPlayers", field: "players" },
  { key: "overviewOnline", field: "playing" },
  { key: "overviewCampaigns", field: "campaigns" },
  { key: "overviewMaps", field: "maps" },
]

const PHASES: readonly { key: MessageKey; field: keyof Overview }[] = [
  { key: "overviewLive", field: "campaigns_live" },
  { key: "overviewPreparing", field: "campaigns_preparing" },
  { key: "overviewFinished", field: "campaigns_finished" },
]

export function GateBoard() {
  const { t, language } = useI18n()
  const [board, setBoard] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    let seen = false
    const controller = new AbortController()
    let retry = 0

    const accept = (found: Overview) => {
      if (!current) {
        return
      }
      seen = true
      setBoard(found)
      setFailed(false)
    }

    loadOverview().then(accept).catch(() => {
      if (current && !seen) {
        setFailed(true)
      }
    })

    const listen = () => {
      openOverviewStream(accept, controller.signal).catch(() => {
        if (!current || controller.signal.aborted) {
          return
        }
        retry = window.setTimeout(listen, 2000)
      })
    }
    listen()

    return () => {
      current = false
      controller.abort()
      window.clearTimeout(retry)
    }
  }, [])

  if (failed) {
    return (
      <p className="gate-board-note" role="status">
        {t("overviewUnavailable")}
      </p>
    )
  }

  return (
    <div className="gate-board" aria-busy={board ? undefined : true}>
      {board ? null : (
        <p className="gate-board-status" role="status">
          {t("overviewLoading")}
        </p>
      )}
      <div className="gate-rows" role="group" aria-label={t("overviewTitle")}>
        <dl>
          {HEADLINE.map((figure) => (
            <div key={figure.field}>
              <dt>{t(figure.key)}</dt>
              <dd className={board ? undefined : "gate-board-pending"}>
                {board ? board[figure.field].toLocaleString(language) : "\u00a0"}
              </dd>
            </div>
          ))}
        </dl>
        <dl className="gate-phases">
          {PHASES.map((figure) => (
            <div key={figure.field}>
              <dt>{t(figure.key)}</dt>
              <dd className={board ? undefined : "gate-board-pending"}>
                {board ? board[figure.field].toLocaleString(language) : "\u00a0"}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
