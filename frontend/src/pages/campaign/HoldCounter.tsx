import type { CampaignDetail } from "../../api"
import { useI18n } from "../../i18n/language"

export function HoldCounter({ campaign }: { campaign: CampaignDetail }) {
  const { t } = useI18n()
  if (campaign.phase !== "orders" && campaign.phase !== "battles") return null
  const held = campaign.fortresses.filter((fort) =>
    Boolean(fort.holder_id) && fort.holder_id !== fort.player_id && (fort.hold ?? 0) > 0,
  )
  if (held.length === 0) return null
  const alias = (playerId: string) =>
    campaign.members.find((member) => member.player_id === playerId)?.alias ?? playerId
  return (
    <section className="hold-counter" aria-label={t("holdCounterTitle")}>
      <h2>{t("holdCounterTitle")}</h2>
      <ul>
        {held.map((fort) => (
          <li key={`${fort.q},${fort.r}`}>
            {t("holdCounterProgress", {
              holder: alias(fort.holder_id ?? ""),
              owner: alias(fort.player_id),
              hold: String(fort.hold ?? 0),
              need: String(campaign.rules.hold_turns),
            })}
          </li>
        ))}
      </ul>
    </section>
  )
}
