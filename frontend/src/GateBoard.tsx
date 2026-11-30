import { useEffect, useState } from "react"

import { loadOverview, type Overview } from "./api"
import type { MessageKey } from "./i18n/catalog"
import { useI18n } from "./i18n/language"

const FIGURES: readonly { key: MessageKey; field: keyof Overview }[] = [
  { key: "overviewPlayers", field: "players" },
  { key: "overviewOnline", field: "players_online" },
  { key: "overviewCampaigns", field: "campaigns" },
  { key: "overviewLive", field: "campaigns_live" },
  { key: "overviewPreparing", field: "campaigns_preparing" },
  { key: "overviewFinished", field: "campaigns_finished" },
  { key: "overviewMaps", field: "maps" },
]

export function GateBoard() {
  const { t, language } = useI18n()
  const [board, setBoard] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    loadOverview()
      .then((found) => {
        if (current) {
          setBoard(found)
        }
      })
      .catch(() => {
        if (current) {
          setFailed(true)
        }
      })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p className="gate-board-note" role="status">
        {t("overviewUnavailable")}
      </p>
    )
  }
  if (!board) {
    return (
      <p className="gate-board-note" role="status">
        {t("overviewLoading")}
      </p>
    )
  }
  return (
    <dl className="gate-board" aria-label={t("overviewTitle")}>
      {FIGURES.map((figure) => (
        <div key={figure.field}>
          <dt>{t(figure.key)}</dt>
          <dd>{board[figure.field].toLocaleString(language)}</dd>
        </div>
      ))}
    </dl>
  )
}
