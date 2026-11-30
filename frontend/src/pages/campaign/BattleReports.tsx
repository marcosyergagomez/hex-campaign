import type { CampaignBattle, CampaignDetail } from "../../api"
import type { MessageKey } from "../../i18n/catalog"
import { useI18n } from "../../i18n/language"
import { useBattleReport } from "./useBattleReport"
import type { CampaignSession } from "./useCampaignSession"

function battleStatus(battle: CampaignBattle): MessageKey {
  if (battle.due) return "battleDueAdmin"
  if (!battle.yours) return "battlePendingYours"
  if (battle.conflict) return "battleDisagreement"
  return "battleWaitingRival"
}

export function BattleReports({ session }: { session: CampaignSession }) {
  const { t } = useI18n()
  const { report, sending } = useBattleReport(session)
  const campaign = session.campaign
  const you = campaign?.you
  if (!campaign || campaign.phase !== "battles" || !you || you.status !== "active") return null
  const open = campaign.battles.filter((battle) =>
    battle.result === null && !battle.reverted && battle.players.includes(you.player_id),
  )
  if (open.length === 0) return null
  return (
    <section className="battle-reports" aria-label={t("battleReportsTitle")}>
      <h2>{t("battleReportsTitle")}</h2>
      {open.map((battle) => (
        <BattleReport
          key={battle.id}
          campaign={campaign}
          battle={battle}
          busy={session.busy || sending !== null}
          onReport={(result) => {
            if (battle.yours === result) return
            void report(battle.id, result)
          }}
        />
      ))}
    </section>
  )
}

function BattleReport({
  campaign,
  battle,
  busy,
  onReport,
}: {
  campaign: CampaignDetail
  battle: CampaignBattle
  busy: boolean
  onReport: (result: string) => void
}) {
  const { t } = useI18n()
  const alias = (playerId: string) =>
    campaign.members.find((member) => member.player_id === playerId)?.alias ?? playerId
  return (
    <div className="battle-report">
      <p>{t("adminBattleAt", { q: String(battle.q), r: String(battle.r) })}</p>
      <p className="battle-report-status">{t(battleStatus(battle))}</p>
      {battle.due ? null : (
        <span>
          {battle.players.map((playerId) => (
            <button
              key={playerId}
              type="button"
              disabled={busy}
              aria-pressed={battle.yours === playerId}
              onClick={() => onReport(playerId)}
            >
              {t("adminJudgeFor", { name: alias(playerId) })}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            aria-pressed={battle.yours === "draw"}
            onClick={() => onReport("draw")}
          >
            {t("adminJudgeDraw")}
          </button>
        </span>
      )}
    </div>
  )
}
