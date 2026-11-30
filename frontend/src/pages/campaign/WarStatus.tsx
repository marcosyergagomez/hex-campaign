import type { CampaignDetail } from "../../api"
import type { MessageKey } from "../../i18n/catalog"
import { useI18n } from "../../i18n/language"

function inactiveKey(cause: string | undefined): MessageKey {
  if (cause === "missed") return "warNoticeMissed"
  if (cause === "account") return "warNoticeAccount"
  if (cause === "withdrawn") return "warNoticeWithdrawn"
  return "warInactive"
}

export function WarStatus({ campaign }: { campaign: CampaignDetail }) {
  const { t } = useI18n()
  if (campaign.phase !== "orders" && campaign.phase !== "battles") return null
  const notices = campaign.notices ?? []
  const dueBattles = campaign.battles.some(
    (battle) => battle.due && battle.result === null && !battle.reverted,
  )
  const overdue = campaign.phase === "orders" ? campaign.ordersDue === true : dueBattles
  const clock = campaign.phase === "orders"
    ? t("warDeadlineOrders", { days: String(campaign.rules.order_days) })
    : t("warDeadlineBattles", { days: String(campaign.rules.battle_days) })
  const overdueText = campaign.phase === "orders"
    ? t("warDeadlineOrdersDue")
    : t("warDeadlineBattlesDue")
  const lines = campaign.members.flatMap((member) => {
    if (member.status === "expelled" || member.status === "eliminated") return []
    if (member.status === "inactive") {
      const cause = notices.find(
        (notice) => notice.code === "player_inactive" && notice.playerId === member.player_id,
      )?.cause
      return [{ id: member.player_id, text: t(inactiveKey(cause), { name: member.alias }) }]
    }
    if (campaign.phase !== "orders") return []
    const missed = member.missed
    const silent = typeof missed === "number" && missed > 0
    if (!member.orders_locked || silent) {
      const text = silent
        ? t("warSilenceMissed", {
          name: member.alias,
          missed: String(missed),
          limit: String(campaign.rules.missed_turns),
        })
        : t("warSilence", { name: member.alias })
      return [{ id: member.player_id, text }]
    }
    return []
  })
  return (
    <section className="war-status" aria-label={t("warStatusTitle")}>
      <p className={overdue ? "war-status-due" : undefined}>
        {clock}
        {overdue ? ` · ${overdueText}` : ""}
      </p>
      {lines.length > 0 ? (
        <ul>
          {lines.map((line) => (
            <li key={line.id}>{line.text}</li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
