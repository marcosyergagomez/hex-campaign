import { useEffect, useRef, useState, type FormEvent } from "react"

import type { CampaignDetail, CampaignRules, Visibility } from "../../api"
import { SelectField } from "../../form"
import { useI18n } from "../../i18n/language"
import { visibilityKey } from "./phase"

const TERRAIN: readonly Visibility[] = ["total", "charted", "home"]
const LEGACY: readonly Visibility[] = ["full", "adjacent", "anonymous"]

function visibilityChoices(current: Visibility): readonly Visibility[] {
  return TERRAIN.includes(current) ? TERRAIN : LEGACY
}

function seatedCount(campaign: CampaignDetail): number {
  return campaign.members.filter((member) => member.status !== "expelled").length
}

function seatChoices(seats: number, occupied: number): number[] {
  const floor = Math.max(2, Math.min(occupied, seats))
  const choices: number[] = []
  for (let count = floor; count <= seats; count += 1) choices.push(count)
  return choices.length > 0 ? choices : [seats]
}

function whole(value: string, min: number, max: number): number | null {
  if (!/^\d{1,2}$/.test(value)) return null
  const parsed = Number(value)
  if (parsed < min || parsed > max) return null
  return parsed
}

function sameEditable(left: CampaignRules, right: CampaignRules): boolean {
  return (
    left.seats === right.seats &&
    left.visibility === right.visibility &&
    left.order_days === right.order_days &&
    left.battle_days === right.battle_days &&
    left.missed_turns === right.missed_turns
  )
}

function numbered(values: readonly number[]): { value: string; label: string }[] {
  return values.map((count) => ({ value: String(count), label: String(count) }))
}

export function LobbyRulesForm({
  campaign,
  busy,
  onSave,
}: {
  campaign: CampaignDetail
  busy: boolean
  onSave: (rules: CampaignRules) => Promise<void>
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(campaign.rules)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const savedRules = useRef<CampaignRules | null>(null)
  const campaignSeen = useRef(campaign.id)
  const base = useRef(campaign.rules)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const seats = seatChoices(campaign.rules.seats, seatedCount(campaign))
  const sights = visibilityChoices(campaign.rules.visibility)
  const days = numbered(Array.from({ length: 30 }, (_, index) => index + 1))
  const dirty = !sameEditable(draft, campaign.rules)

  useEffect(() => {
    if (campaignSeen.current !== campaign.id) {
      campaignSeen.current = campaign.id
      base.current = campaign.rules
      setDraft(campaign.rules)
      savedRules.current = null
      setSaved(false)
      return
    }
    const dirty = !sameEditable(draftRef.current, base.current)
    base.current = campaign.rules
    if (!dirty) setDraft(campaign.rules)
    if (savedRules.current && sameEditable(savedRules.current, campaign.rules)) return
    savedRules.current = null
    setSaved(false)
  }, [campaign.id, campaign.revision, campaign.rules])

  function edit(next: CampaignRules) {
    savedRules.current = null
    setSaved(false)
    setDraft(next)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!dirty || busy || saving) return
    setSaving(true)
    try {
      await onSave(draft)
      savedRules.current = draft
      setSaved(true)
    } catch {
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="detail-panel">
      <h2>{t("lobbyRulesTitle")}</h2>
      <p className="quiet">{t("lobbyRulesHint")}</p>
      <form className="lobby-rules" onSubmit={(event) => { void save(event) }}>
        <SelectField
          label={t("ruleSeats")}
          name="lobby_seats"
          value={String(draft.seats)}
          hint={t("lobbySeatsHint")}
          options={numbered(seats)}
          disabled={busy || seats.length < 2}
          onChange={(value) => {
            const next = whole(value, seats[0] ?? 2, campaign.rules.seats)
            if (next !== null) edit({ ...draft, seats: next })
          }}
        />
        <SelectField
          label={t("ruleVisibility")}
          name="lobby_visibility"
          value={draft.visibility}
          hint={t("ruleVisibilityHint")}
          options={sights.map((value) => ({ value, label: t(visibilityKey(value)) }))}
          disabled={busy}
          onChange={(value) => {
            const next = sights.find((item) => item === value)
            if (next) edit({ ...draft, visibility: next })
          }}
        />
        <SelectField
          label={t("ruleOrderDays")}
          name="lobby_order_days"
          value={String(draft.order_days)}
          hint={t("ruleOrderDaysHint")}
          options={days}
          disabled={busy}
          onChange={(value) => {
            const next = whole(value, 1, 30)
            if (next !== null) edit({ ...draft, order_days: next })
          }}
        />
        <SelectField
          label={t("ruleBattleDays")}
          name="lobby_battle_days"
          value={String(draft.battle_days)}
          hint={t("ruleBattleDaysHint")}
          options={days}
          disabled={busy}
          onChange={(value) => {
            const next = whole(value, 1, 30)
            if (next !== null) edit({ ...draft, battle_days: next })
          }}
        />
        <SelectField
          label={t("ruleMissedTurns")}
          name="lobby_missed_turns"
          value={String(draft.missed_turns)}
          hint={t("ruleMissedTurnsHint")}
          options={numbered([1, 2, 3, 4, 5])}
          disabled={busy}
          onChange={(value) => {
            const next = whole(value, 1, 5)
            if (next !== null) edit({ ...draft, missed_turns: next })
          }}
        />
        <button type="submit" disabled={busy || saving || !dirty}>
          {saving ? t("lobbyRulesSaving") : t("lobbyRulesSave")}
        </button>
        {saved ? <p className="quiet" role="status">{t("lobbyRulesSaved")}</p> : null}
      </form>
    </article>
  )
}
