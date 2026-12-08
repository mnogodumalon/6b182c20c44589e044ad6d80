/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'lehrkraefte'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.lehrkraefte.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.lehrkraefte.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.lehrkraefte.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.lehrkraefte              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   lehrkraefte: vorname, nachname, instrumente, email, aktiv  ·  ← probestundenzeiten (list + contextual +) · ← probestunden_buchungen (list + contextual +)
 *   probestundenzeiten: lehrkraft, wochentag, startzeit  ·  → lehrkraefte · ← probestunden_buchungen (list + contextual +)
 *   sperrzeitraeume: bezeichnung, startdatum, enddatum
 *   probestunden_buchungen: instrument, lehrkraft, probestundenzeit, termin, schueler_vorname, schueler_nachname, geburtsdatum, vorkenntnisse, …  ·  → lehrkraefte · → probestundenzeiten
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Lehrkraefte, Probestundenzeiten, Sperrzeitraeume, ProbestundenBuchungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichProbestundenzeiten, enrichProbestundenBuchungen } from '@/lib/enrich';
import type { EnrichedProbestundenzeiten, EnrichedProbestundenBuchungen } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { LehrkraefteDialog, type LehrkraefteDialogDefaults } from '@/components/dialogs/LehrkraefteDialog';
import { LehrkraefteDetails } from '@/components/details/LehrkraefteDetails';
import { ProbestundenzeitenDialog, type ProbestundenzeitenDialogDefaults } from '@/components/dialogs/ProbestundenzeitenDialog';
import { ProbestundenzeitenDetails } from '@/components/details/ProbestundenzeitenDetails';
import { SperrzeitraeumeDialog, type SperrzeitraeumeDialogDefaults } from '@/components/dialogs/SperrzeitraeumeDialog';
import { SperrzeitraeumeDetails } from '@/components/details/SperrzeitraeumeDetails';
import { ProbestundenBuchungenDialog, type ProbestundenBuchungenDialogDefaults } from '@/components/dialogs/ProbestundenBuchungenDialog';
import { ProbestundenBuchungenDetails } from '@/components/details/ProbestundenBuchungenDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'lehrkraefte'; record: Lehrkraefte }
  | { type: 'probestundenzeiten'; record: EnrichedProbestundenzeiten }
  | { type: 'sperrzeitraeume'; record: Sperrzeitraeume }
  | { type: 'probestundenBuchungen'; record: EnrichedProbestundenBuchungen };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  lehrkraefte: EntityCrudApi<Lehrkraefte, LehrkraefteDialogDefaults>;
  probestundenzeiten: EntityCrudApi<Probestundenzeiten, ProbestundenzeitenDialogDefaults>;
  sperrzeitraeume: EntityCrudApi<Sperrzeitraeume, SperrzeitraeumeDialogDefaults>;
  probestundenBuchungen: EntityCrudApi<ProbestundenBuchungen, ProbestundenBuchungenDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { lehrkraefte: Lehrkraefte[]; probestundenzeiten: EnrichedProbestundenzeiten[]; sperrzeitraeume: Sperrzeitraeume[]; probestundenBuchungen: EnrichedProbestundenBuchungen[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [lehrkraefteDialog, setLehrkraefteDialog] = useState<{ defaults?: LehrkraefteDialogDefaults; editing?: Lehrkraefte } | null>(null);
  const [probestundenzeitenDialog, setProbestundenzeitenDialog] = useState<{ defaults?: ProbestundenzeitenDialogDefaults; editing?: Probestundenzeiten } | null>(null);
  const [sperrzeitraeumeDialog, setSperrzeitraeumeDialog] = useState<{ defaults?: SperrzeitraeumeDialogDefaults; editing?: Sperrzeitraeume } | null>(null);
  const [probestundenBuchungenDialog, setProbestundenBuchungenDialog] = useState<{ defaults?: ProbestundenBuchungenDialogDefaults; editing?: ProbestundenBuchungen } | null>(null);
  const enrichedProbestundenzeiten = useMemo(() => enrichProbestundenzeiten(data.probestundenzeiten, { lehrkraefteMap: data.lehrkraefteMap }), [data.probestundenzeiten, data.lehrkraefteMap]);
  const enrichedProbestundenBuchungen = useMemo(() => enrichProbestundenBuchungen(data.probestundenBuchungen, { lehrkraefteMap: data.lehrkraefteMap, probestundenzeitenMap: data.probestundenzeitenMap }), [data.probestundenBuchungen, data.lehrkraefteMap, data.probestundenzeitenMap]);

  function detailLehrkraefte(record: Lehrkraefte, push = false) {
    const item: OverlayItem = { type: 'lehrkraefte', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitLehrkraefte(fields: Lehrkraefte['fields']) {
    const editing = lehrkraefteDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setLehrkraefte(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateLehrkraefteEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('lehrkraefte')} — ${t('crud_updated')}`, async () => {
        data.setLehrkraefte(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateLehrkraefteEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('lehrkraefte', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createLehrkraefteEntry(fields);
      undoToast(`${appLabel('lehrkraefte')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('lehrkraefte', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailProbestundenzeiten(record: Probestundenzeiten, push = false) {
    const rec = enrichedProbestundenzeiten.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'probestundenzeiten', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitProbestundenzeiten(fields: Probestundenzeiten['fields']) {
    const editing = probestundenzeitenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setProbestundenzeiten(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateProbestundenzeitenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('probestundenzeiten')} — ${t('crud_updated')}`, async () => {
        data.setProbestundenzeiten(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateProbestundenzeitenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('probestundenzeiten', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createProbestundenzeitenEntry(fields);
      undoToast(`${appLabel('probestundenzeiten')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('probestundenzeiten', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailSperrzeitraeume(record: Sperrzeitraeume, push = false) {
    const item: OverlayItem = { type: 'sperrzeitraeume', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitSperrzeitraeume(fields: Sperrzeitraeume['fields']) {
    const editing = sperrzeitraeumeDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setSperrzeitraeume(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateSperrzeitraeumeEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('sperrzeitraeume')} — ${t('crud_updated')}`, async () => {
        data.setSperrzeitraeume(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateSperrzeitraeumeEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('sperrzeitraeume', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createSperrzeitraeumeEntry(fields);
      undoToast(`${appLabel('sperrzeitraeume')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('sperrzeitraeume', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailProbestundenBuchungen(record: ProbestundenBuchungen, push = false) {
    const rec = enrichedProbestundenBuchungen.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'probestundenBuchungen', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitProbestundenBuchungen(fields: ProbestundenBuchungen['fields']) {
    const editing = probestundenBuchungenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setProbestundenBuchungen(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateProbestundenBuchungenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('probestunden_buchungen')} — ${t('crud_updated')}`, async () => {
        data.setProbestundenBuchungen(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateProbestundenBuchungenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('probestunden_buchungen', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createProbestundenBuchungenEntry(fields);
      undoToast(`${appLabel('probestunden_buchungen')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('probestunden_buchungen', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <LehrkraefteDialog
        open={lehrkraefteDialog !== null}
        onClose={() => setLehrkraefteDialog(null)}
        onSubmit={submitLehrkraefte}
        defaultValues={lehrkraefteDialog?.defaults}
        recordId={lehrkraefteDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Lehrkraefte']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Lehrkraefte']}
      />
      <ProbestundenzeitenDialog
        open={probestundenzeitenDialog !== null}
        onClose={() => setProbestundenzeitenDialog(null)}
        onSubmit={submitProbestundenzeiten}
        defaultValues={probestundenzeitenDialog?.defaults}
        recordId={probestundenzeitenDialog?.editing?.record_id}
        lehrkraefteList={data.lehrkraefte}
        enablePhotoScan={AI_PHOTO_SCAN['Probestundenzeiten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Probestundenzeiten']}
      />
      <SperrzeitraeumeDialog
        open={sperrzeitraeumeDialog !== null}
        onClose={() => setSperrzeitraeumeDialog(null)}
        onSubmit={submitSperrzeitraeume}
        defaultValues={sperrzeitraeumeDialog?.defaults}
        recordId={sperrzeitraeumeDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Sperrzeitraeume']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Sperrzeitraeume']}
      />
      <ProbestundenBuchungenDialog
        open={probestundenBuchungenDialog !== null}
        onClose={() => setProbestundenBuchungenDialog(null)}
        onSubmit={submitProbestundenBuchungen}
        defaultValues={probestundenBuchungenDialog?.defaults}
        recordId={probestundenBuchungenDialog?.editing?.record_id}
        lehrkraefteList={data.lehrkraefte}
        probestundenzeitenList={data.probestundenzeiten}
        enablePhotoScan={AI_PHOTO_SCAN['ProbestundenBuchungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['ProbestundenBuchungen']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'lehrkraefte') {
            return (
              <>
                <RecordHeader title={displayNameOf('lehrkraefte', top.record.fields as Record<string, unknown>) || appLabel('lehrkraefte')} subtitle={undefined} />
                <LehrkraefteDetails
                  record={top.record}
                  probestundenzeitenList={data.probestundenzeiten}
                  onOpenProbestundenzeiten={(r) => detailProbestundenzeiten(r, true)}
                  onAddProbestundenzeiten={perms.canWrite('probestundenzeiten') ? () => setProbestundenzeitenDialog({ defaults: { lehrkraft: createRecordUrl(APP_IDS.LEHRKRAEFTE, top.record.record_id) } }) : undefined}
                  probestundenBuchungenList={data.probestundenBuchungen}
                  onOpenProbestundenBuchungen={(r) => detailProbestundenBuchungen(r, true)}
                  onAddProbestundenBuchungen={perms.canWrite('probestunden_buchungen') ? () => setProbestundenBuchungenDialog({ defaults: { lehrkraft: createRecordUrl(APP_IDS.LEHRKRAEFTE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'probestundenzeiten') {
            return (
              <>
                <RecordHeader title={displayNameOf('probestundenzeiten', top.record.fields as Record<string, unknown>) || appLabel('probestundenzeiten')} subtitle={undefined} />
                <ProbestundenzeitenDetails
                  record={top.record}
                  lehrkraefteList={data.lehrkraefte}
                  onOpenLehrkraefte={(r) => detailLehrkraefte(r, true)}
                  probestundenBuchungenList={data.probestundenBuchungen}
                  onOpenProbestundenBuchungen={(r) => detailProbestundenBuchungen(r, true)}
                  onAddProbestundenBuchungen={perms.canWrite('probestunden_buchungen') ? () => setProbestundenBuchungenDialog({ defaults: { probestundenzeit: createRecordUrl(APP_IDS.PROBESTUNDENZEITEN, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'sperrzeitraeume') {
            return (
              <>
                <RecordHeader title={displayNameOf('sperrzeitraeume', top.record.fields as Record<string, unknown>) || appLabel('sperrzeitraeume')} subtitle={top.record.fields.startdatum ? formatDate(top.record.fields.startdatum) : undefined} />
                <SperrzeitraeumeDetails
                  record={top.record}
                />
              </>
            );
          }
          if (top.type === 'probestundenBuchungen') {
            return (
              <>
                <RecordHeader title={displayNameOf('probestunden_buchungen', top.record.fields as Record<string, unknown>) || appLabel('probestunden_buchungen')} subtitle={top.record.fields.termin ? formatDate(top.record.fields.termin) : undefined} />
                <ProbestundenBuchungenDetails
                  record={top.record}
                  lehrkraefteList={data.lehrkraefte}
                  onOpenLehrkraefte={(r) => detailLehrkraefte(r, true)}
                  probestundenzeitenList={data.probestundenzeiten}
                  onOpenProbestundenzeiten={(r) => detailProbestundenzeiten(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'lehrkraefte') return perms.canWrite('lehrkraefte');
          if (top.type === 'probestundenzeiten') return perms.canWrite('probestundenzeiten');
          if (top.type === 'sperrzeitraeume') return perms.canWrite('sperrzeitraeume');
          if (top.type === 'probestundenBuchungen') return perms.canWrite('probestunden_buchungen');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'lehrkraefte') setLehrkraefteDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'probestundenzeiten') setProbestundenzeitenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'sperrzeitraeume') setSperrzeitraeumeDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'probestundenBuchungen') setProbestundenBuchungenDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    lehrkraefte: {
      openCreate: (defaults?: LehrkraefteDialogDefaults) => (perms.canWrite('lehrkraefte') ? setLehrkraefteDialog({ defaults }) : refuse()),
      openEdit: (record: Lehrkraefte) => (perms.canWrite('lehrkraefte') ? setLehrkraefteDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Lehrkraefte) => detailLehrkraefte(record, false),
      canWrite: perms.canWrite('lehrkraefte'),
    },
    probestundenzeiten: {
      openCreate: (defaults?: ProbestundenzeitenDialogDefaults) => (perms.canWrite('probestundenzeiten') ? setProbestundenzeitenDialog({ defaults }) : refuse()),
      openEdit: (record: Probestundenzeiten) => (perms.canWrite('probestundenzeiten') ? setProbestundenzeitenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Probestundenzeiten) => detailProbestundenzeiten(record, false),
      canWrite: perms.canWrite('probestundenzeiten'),
    },
    sperrzeitraeume: {
      openCreate: (defaults?: SperrzeitraeumeDialogDefaults) => (perms.canWrite('sperrzeitraeume') ? setSperrzeitraeumeDialog({ defaults }) : refuse()),
      openEdit: (record: Sperrzeitraeume) => (perms.canWrite('sperrzeitraeume') ? setSperrzeitraeumeDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Sperrzeitraeume) => detailSperrzeitraeume(record, false),
      canWrite: perms.canWrite('sperrzeitraeume'),
    },
    probestundenBuchungen: {
      openCreate: (defaults?: ProbestundenBuchungenDialogDefaults) => (perms.canWrite('probestunden_buchungen') ? setProbestundenBuchungenDialog({ defaults }) : refuse()),
      openEdit: (record: ProbestundenBuchungen) => (perms.canWrite('probestunden_buchungen') ? setProbestundenBuchungenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: ProbestundenBuchungen) => detailProbestundenBuchungen(record, false),
      canWrite: perms.canWrite('probestunden_buchungen'),
    },
    enriched: { lehrkraefte: data.lehrkraefte, probestundenzeiten: enrichedProbestundenzeiten, sperrzeitraeume: data.sperrzeitraeume, probestundenBuchungen: enrichedProbestundenBuchungen },
  };
}
