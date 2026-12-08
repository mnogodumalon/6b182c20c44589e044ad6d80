import type { Probestundenzeiten, Lehrkraefte, ProbestundenBuchungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface ProbestundenzeitenDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Probestundenzeiten;
  /** N:1-Ziel „Lehrkraefte": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  lehrkraefteList: Lehrkraefte[];
  /** Klick auf die Lehrkraefte-Relation → overlay.push auf dessen Detail. */
  onOpenLehrkraefte?: (record: Lehrkraefte) => void;
  /** 1:N „Probestunden-Buchungen" (probestundenzeit): VOLLE Liste — der Block filtert auf diesen Record. */
  probestundenBuchungenList: ProbestundenBuchungen[];
  /** Zeilen-Klick → overlay.push auf das ProbestundenBuchungen-Detail (nie der Edit-Dialog). */
  onOpenProbestundenBuchungen: (record: ProbestundenBuchungen) => void;
  /** Kontextuelles „+": öffnet den ProbestundenBuchungen-Dialog mit diesem Record vorgesetzt. */
  onAddProbestundenBuchungen?: () => void;
}

export function ProbestundenzeitenDetails({
  record,
  lehrkraefteList,
  onOpenLehrkraefte,
  probestundenBuchungenList,
  onOpenProbestundenBuchungen,
  onAddProbestundenBuchungen,
}: ProbestundenzeitenDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const lehrkraftTarget = lehrkraefteList.find(r => r.record_id === extractRecordId(record.fields.lehrkraft));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('probestundenzeiten', 'wochentag')} value={record.fields.wochentag} format="pill" />
        <RecordField label={fieldLabel('probestundenzeiten', 'startzeit')} value={record.fields.startzeit} format="text" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={1}>
        <RecordRelation
          label={fieldLabel('probestundenzeiten', 'lehrkraft')}
          name={lehrkraftTarget ? (displayNameOf('lehrkraefte', lehrkraftTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[lehrkraftTarget?.fields.email].filter(Boolean).join(' · ') || undefined}
          onClick={lehrkraftTarget && onOpenLehrkraefte ? () => onOpenLehrkraefte!(lehrkraftTarget!) : undefined}
        />
      </RecordSection>

      <SatelliteSection
        title={appLabel('probestunden_buchungen')}
        items={probestundenBuchungenList.filter(r => extractRecordId(r.fields.probestundenzeit) === record.record_id)}
        map={r => ({ name: displayNameOf('probestunden_buchungen', r.fields as Record<string, unknown>) || appLabel('probestunden_buchungen'), meta: displayPart(r.fields.termin) })}
        onOpen={onOpenProbestundenBuchungen}
        onAdd={onAddProbestundenBuchungen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.PROBESTUNDENZEITEN} recordId={record.record_id} readOnly={!perms.canWrite('probestundenzeiten')} />
    </>
  );
}
