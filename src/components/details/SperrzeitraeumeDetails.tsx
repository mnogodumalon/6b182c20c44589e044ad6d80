import type { Sperrzeitraeume } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { usePermissions } from '@/lib/permissions';

export interface SperrzeitraeumeDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Sperrzeitraeume;
}

export function SperrzeitraeumeDetails({
  record,
}: SperrzeitraeumeDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('sperrzeitraeume', 'bezeichnung')} value={record.fields.bezeichnung} format="text" />
        <RecordField label={fieldLabel('sperrzeitraeume', 'startdatum')} value={record.fields.startdatum} format="date" />
        <RecordField label={fieldLabel('sperrzeitraeume', 'enddatum')} value={record.fields.enddatum} format="date" />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.SPERRZEITRAEUME} recordId={record.record_id} readOnly={!perms.canWrite('sperrzeitraeume')} />
    </>
  );
}
