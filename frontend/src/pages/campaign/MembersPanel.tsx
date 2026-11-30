import type { CampaignDetail, CampaignMember } from "../../api"
import { useI18n } from "../../i18n/language"
import { InvitePanel } from "../InvitePanel"

function canAppoint(campaign: CampaignDetail, member: CampaignMember): boolean {
  return (
    campaign.you?.role === "owner" &&
    member.status === "active" &&
    member.role === "player" &&
    member.player_id !== campaign.you.player_id
  )
}

export function MembersPanel({
  campaign,
  busy,
  starting = false,
  canInvite,
  canStart,
  seatsFull,
  admins = [],
  onToggleAdmin,
  onInvite,
  onStart,
  onRestore,
  onExpel,
}: {
  campaign: CampaignDetail
  busy: boolean
  starting?: boolean
  canInvite: boolean
  canStart: boolean
  seatsFull: boolean
  admins?: readonly string[]
  onToggleAdmin?: (playerId: string, marked: boolean) => void
  onInvite?: (alias: string) => Promise<void>
  onStart?: () => void
  onRestore: (playerId: string) => void
  onExpel: (playerId: string) => void
}) {
  const { t } = useI18n()
  const staff = campaign.you?.role === "owner" || campaign.you?.role === "admin"
  const appointable = campaign.members.some((member) => canAppoint(campaign, member))
  return (
    <article className="detail-panel">
      <h2>{t("membersTitle")}</h2>
      {onToggleAdmin && appointable ? (
        <p className="member-appoint-note">
          <span>{t("lobbyAdminMark")}</span>
          {t("lobbyAdminsHint")}
        </p>
      ) : null}
      <ul className="member-list">
        {campaign.members.map((member) => {
          const canManage =
            staff &&
            member.status === "inactive" &&
            member.player_id !== campaign.you?.player_id &&
            campaign.phase !== "finished"
          const appoint = Boolean(onToggleAdmin) && canAppoint(campaign, member)
          const meta = [
            member.role,
            member.status,
            !member.faction ? t("identityPending") : "",
            campaign.phase === "recruiting" && member.status === "active"
              ? member.ready ? t("memberReady") : t("memberNotReady")
              : "",
          ].filter(Boolean).join(" · ")
          return (
            <li key={member.player_id} className="member-row">
              <div className="member-copy">
                <strong>{member.alias}</strong>
                <span className="member-meta">{meta}</span>
              </div>
              {appoint && onToggleAdmin ? (
                <label className={admins.includes(member.player_id) ? "member-appoint is-marked" : "member-appoint"}>
                  <input
                    type="checkbox"
                    aria-label={`${member.alias} ${t("lobbyAdminMark")}`}
                    checked={admins.includes(member.player_id)}
                    disabled={busy}
                    onChange={(event) => onToggleAdmin(member.player_id, event.target.checked)}
                  />
                  <span>{t("lobbyAdminMark")}</span>
                </label>
              ) : null}
              {canManage ? (
                <span className="member-actions">
                  <button type="button" className="button-quiet" disabled={busy} onClick={() => onRestore(member.player_id)}>
                    {t("restoreMember")}
                  </button>
                  <button type="button" className="button-quiet" disabled={busy} onClick={() => onExpel(member.player_id)}>
                    {t("expelMember")}
                  </button>
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
      {campaign.phase === "recruiting" ? (
        <>
          {staff ? null : <p className="quiet">{t("recruitingHint")}</p>}
          {canInvite && onInvite ? <InvitePanel busy={busy} onInvite={onInvite} /> : null}
          {campaign.you?.role === "owner" && onStart ? (
            <button type="button" disabled={busy || !canStart} onClick={onStart}>
              {starting ? t("startingCampaign") : t("startCampaign")}
            </button>
          ) : null}
          {campaign.you?.role === "owner" && !canStart ? (
            <p className="quiet">{!seatsFull ? t("startNeedSeats") : t("startNeedReady")}</p>
          ) : null}
        </>
      ) : null}
    </article>
  )
}
