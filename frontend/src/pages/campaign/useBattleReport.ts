import { useState } from "react"

import { ApiError, getCampaign, reportCampaignBattle } from "../../api"
import { presentError } from "../../presentError"
import type { CampaignSession } from "./useCampaignSession"

export function useBattleReport(session: CampaignSession) {
  const [sending, setSending] = useState<string | null>(null)

  async function report(battleId: string, result: string) {
    const current = session.campaign
    if (!current?.you || sending || session.busy) return
    const campaignId = current.id
    let revision = current.revision
    setSending(battleId)
    session.setBusy(true)
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          session.accept(await reportCampaignBattle(campaignId, battleId, revision, result))
          if (session.mounted.current) session.setErrors({})
          return
        } catch (error: unknown) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 1) throw error
          const fresh = await getCampaign(campaignId)
          session.accept(fresh, true)
          const battle = fresh.battles.find((item) => item.id === battleId)
          const reportable = Boolean(
            battle && !battle.due && battle.result === null && !battle.reverted,
          )
          if (!reportable || fresh.revision === revision) {
            if (!reportable) return
            throw error
          }
          revision = fresh.revision
        }
      }
    } catch (error: unknown) {
      if (session.mounted.current) session.setErrors(presentError(error, "battleReportFailed"))
    } finally {
      if (session.mounted.current) {
        setSending(null)
        session.setBusy(false)
      }
    }
  }

  return { sending, report }
}
