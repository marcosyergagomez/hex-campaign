import type { CampaignDetail } from "../../api"
import { useI18n } from "../../i18n/language"

export function LobbyAdmins({
  campaign,
  selected,
  disabled,
  onToggle,
}: {
  campaign: CampaignDetail
  selected: readonly string[]
  disabled: boolean
  onToggle: (playerId: string, marked: boolean) => void
}) {
  const { t } = useI18n()
  if (campaign.you?.role !== "owner") return null
  const candidates = campaign.members.filter(
    (member) =>
      member.status === "active" &&
      member.role === "player" &&
      member.player_id !== campaign.you?.player_id,
  )
  if (candidates.length === 0) return null
  return (
    <article className="detail-panel">
      <h2>{t("lobbyAdminsTitle")}</h2>
      <p className="quiet">{t("lobbyAdminsHint")}</p>
      <ul className="detail-list">
        {candidates.map((member) => (
          <li key={member.player_id}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={selected.includes(member.player_id)}
                disabled={disabled}
                onChange={(event) => onToggle(member.player_id, event.target.checked)}
              />
              <span>
                <strong>{member.alias}</strong>
                <span className="field-note">{t("lobbyAdminMark")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </article>
  )
}
