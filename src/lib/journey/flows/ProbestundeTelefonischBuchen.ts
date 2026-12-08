/**
 * useProbestundeTelefonischBuchenFlow — the plumbing of the flow « Probestunde für Interessierte buchen », generated from the plan.
 *
 * Writes `probestunden_buchungen`: asks `instrument`, `lehrkraft`, `probestundenzeit`, `termin`, `schueler_vorname`, `schueler_nachname`, `geburtsdatum`, `vorkenntnisse`, `bisher_gespielt`, `email`, `telefon`, `eb_vorname`, `eb_nachname`, `einverstaendnis`.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 4)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useProbestundeTelefonischBuchenFlow({
 *     steps: { lehrkraft: 1, probestundenzeit: 2, instrument: 3, termin: 3, schueler_vorname: 3, schueler_nachname: 3, geburtsdatum: 3, vorkenntnisse: 3, bisher_gespielt: 3, email: 3, telefon: 3, eb_vorname: 3, eb_nachname: 3, einverstaendnis: 3 },
 *     items: { lehrkraft: r => ({ id: r.id, title: fieldText(r, 'vorname') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.lehrkraft.select} {...flow.pick('lehrkraft')} />
 *     <EntitySelectStep {...flow.picks.probestundenzeit.select} {...flow.pick('probestundenzeit')} />
 *     <Bound form={flow.forms.probestunden_buchungen} name="instrument" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="termin" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="schueler_vorname" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="schueler_nachname" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="geburtsdatum" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="vorkenntnisse" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="bisher_gespielt" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="email" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="telefon" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="eb_vorname" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="eb_nachname" />
 *     <Bound form={flow.forms.probestunden_buchungen} name="einverstaendnis" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion, refFilter, combineFilters,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type PlanContext,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type ProbestundeTelefonischBuchenFieldKey = 'bisher_gespielt' | 'eb_nachname' | 'eb_vorname' | 'einverstaendnis' | 'email' | 'geburtsdatum' | 'instrument' | 'lehrkraft' | 'probestundenzeit' | 'schueler_nachname' | 'schueler_vorname' | 'telefon' | 'termin' | 'vorkenntnisse';

export interface ProbestundeTelefonischBuchenForms {
  probestunden_buchungen: StepForm<'probestunden_buchungen'>;
}

// Alias so the option generics stay readable.
type Key = ProbestundeTelefonischBuchenFieldKey;

export interface ProbestundeTelefonischBuchenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    lehrkraft?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    probestundenzeit?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    lehrkraft?: (record: JourneyRecord) => boolean;
    probestundenzeit?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

const DEFAULT_STEPS: Record<string, number> = {"bisher_gespielt": 3, "eb_nachname": 3, "eb_vorname": 3, "einverstaendnis": 3, "email": 3, "geburtsdatum": 3, "instrument": 3, "lehrkraft": 1, "probestundenzeit": 2, "schueler_nachname": 3, "schueler_vorname": 3, "telefon": 3, "termin": 3, "vorkenntnisse": 3};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const PROBESTUNDETELEFONISCHBUCHEN_REVIEW_STEP = 4;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useProbestundeTelefonischBuchenFlow(options: ProbestundeTelefonischBuchenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const probestunden_buchungen = useStepForm('probestunden_buchungen', {
    fields: ["instrument", "lehrkraft", "probestundenzeit", "termin", "schueler_vorname", "schueler_nachname", "geburtsdatum", "vorkenntnisse", "bisher_gespielt", "email", "telefon", "eb_vorname", "eb_nachname", "einverstaendnis"],
    steps: only(steps, ["instrument", "lehrkraft", "probestundenzeit", "termin", "schueler_vorname", "schueler_nachname", "geburtsdatum", "vorkenntnisse", "bisher_gespielt", "email", "telefon", "eb_vorname", "eb_nachname", "einverstaendnis"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["instrument", "lehrkraft", "probestundenzeit", "termin", "schueler_vorname", "schueler_nachname", "geburtsdatum", "vorkenntnisse", "bisher_gespielt", "email", "telefon", "eb_vorname", "eb_nachname", "einverstaendnis"]),
    messages: only(options.messages as Record<string, string> | undefined, ["instrument", "lehrkraft", "probestundenzeit", "termin", "schueler_vorname", "schueler_nachname", "geburtsdatum", "vorkenntnisse", "bisher_gespielt", "email", "telefon", "eb_vorname", "eb_nachname", "einverstaendnis"]),
  });
  const forms: ProbestundeTelefonischBuchenForms = { probestunden_buchungen };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [probestunden_buchungen];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  // a pick that belongs to another pick's record (A9): server filter + its client twin
  const dependsOn = (dep: unknown, field: string) => (typeof dep === 'string' && /^[a-f0-9]{24}$/i.test(dep) ? refFilter(field, dep) : undefined);
  const dependsWhere = (r: JourneyRecord, field: string, dep: unknown) => typeof dep !== 'string' || dep === '' || fieldRef(r, field) === dep;
  const searches = {
    lehrkraft: useRecordSearch(servicePort, 'lehrkraefte', withPickPolicy('lehrkraft', {
      searchFields: ["vorname", "nachname"] as never,
      filter: "r.v_aktiv == True",
      where: (r: JourneyRecord) => (r.fields["aktiv"] === true) && (options.where?.lehrkraft?.(r) ?? true),
      toItem: options.items?.lehrkraft as never,
      claim: 'probestunden_buchungen.lehrkraft',
    })),
    probestundenzeit: useRecordSearch(servicePort, 'probestundenzeiten', withPickPolicy('probestundenzeit', {
      searchFields: ["startzeit"] as never,
      // only the probestundenzeiten of the lehrkraft picked before
      filter: combineFilters(undefined, dependsOn(probestunden_buchungen.get("lehrkraft"), 'lehrkraft')),
      where: (r: JourneyRecord) => (true) && dependsWhere(r, 'lehrkraft', probestunden_buchungen.get("lehrkraft")) && (options.where?.probestundenzeit?.(r) ?? true),
      toItem: options.items?.probestundenzeit as never,
      claim: 'probestunden_buchungen.probestundenzeit',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:probestunde-telefonisch-buchen:read:${entity}`);
  const picks = {
    lehrkraft: { ...searches.lehrkraft, select: { ...searches.lehrkraft.select, create: false as boolean, hint: hintFor('lehrkraft', 'lehrkraefte', {"conditions": [{"field": "aktiv", "op": "eq", "value": "true"}], "mode": "all"} as PickWhere | null) } },
    probestundenzeit: { ...searches.probestundenzeit, select: { ...searches.probestundenzeit.select, create: true as boolean, hint: hintFor('probestundenzeit', 'probestundenzeiten', null as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'probestunden_buchungen', entity: 'probestunden_buchungen', form: probestunden_buchungen, label: nounOne('probestunden_buchungen', entityLabel('probestunden_buchungen')), primary: true,    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'probestunde-telefonisch-buchen', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('instrument'); if (v !== null && isEmptyValue(probestunden_buchungen.get('instrument'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('instrument', coerce(probestunden_buchungen, 'instrument', v)); }
    { const v = linkedParams.get('termin'); if (v !== null && isEmptyValue(probestunden_buchungen.get('termin'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('termin', coerce(probestunden_buchungen, 'termin', v)); }
    { const v = linkedParams.get('schueler_vorname'); if (v !== null && isEmptyValue(probestunden_buchungen.get('schueler_vorname'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('schueler_vorname', coerce(probestunden_buchungen, 'schueler_vorname', v)); }
    { const v = linkedParams.get('schueler_nachname'); if (v !== null && isEmptyValue(probestunden_buchungen.get('schueler_nachname'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('schueler_nachname', coerce(probestunden_buchungen, 'schueler_nachname', v)); }
    { const v = linkedParams.get('geburtsdatum'); if (v !== null && isEmptyValue(probestunden_buchungen.get('geburtsdatum'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('geburtsdatum', coerce(probestunden_buchungen, 'geburtsdatum', v)); }
    { const v = linkedParams.get('vorkenntnisse'); if (v !== null && isEmptyValue(probestunden_buchungen.get('vorkenntnisse'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('vorkenntnisse', coerce(probestunden_buchungen, 'vorkenntnisse', v)); }
    { const v = linkedParams.get('bisher_gespielt'); if (v !== null && isEmptyValue(probestunden_buchungen.get('bisher_gespielt'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('bisher_gespielt', coerce(probestunden_buchungen, 'bisher_gespielt', v)); }
    { const v = linkedParams.get('email'); if (v !== null && isEmptyValue(probestunden_buchungen.get('email'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('email', coerce(probestunden_buchungen, 'email', v)); }
    { const v = linkedParams.get('telefon'); if (v !== null && isEmptyValue(probestunden_buchungen.get('telefon'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('telefon', coerce(probestunden_buchungen, 'telefon', v)); }
    { const v = linkedParams.get('eb_vorname'); if (v !== null && isEmptyValue(probestunden_buchungen.get('eb_vorname'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('eb_vorname', coerce(probestunden_buchungen, 'eb_vorname', v)); }
    { const v = linkedParams.get('eb_nachname'); if (v !== null && isEmptyValue(probestunden_buchungen.get('eb_nachname'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('eb_nachname', coerce(probestunden_buchungen, 'eb_nachname', v)); }
    { const v = linkedParams.get('einverstaendnis'); if (v !== null && isEmptyValue(probestunden_buchungen.get('einverstaendnis'))) (probestunden_buchungen.set as (k: string, v: unknown) => void)('einverstaendnis', coerce(probestunden_buchungen, 'einverstaendnis', v)); }
    {
      const cur = forms.probestunden_buchungen.get('lehrkraft');
      const fromLink = linkedParams.get('lehrkraft');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.probestunden_buchungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('lehrkraefte', id).then(rec => {
        if (!on || !rec) return;
        picks.lehrkraft.adopt(rec);
        const name = picks.lehrkraft.labelOf(rec.id) ?? rec.id;
        (forms.probestunden_buchungen.set as (k: string, v: unknown, l?: string) => void)('lehrkraft', rec.id, name);
        prefillFrom('lehrkraft', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.probestunden_buchungen.get('probestundenzeit');
      const fromLink = linkedParams.get('probestundenzeit');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.probestunden_buchungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('probestundenzeiten', id).then(rec => {
        if (!on || !rec) return;
        picks.probestundenzeit.adopt(rec);
        const name = picks.probestundenzeit.labelOf(rec.id) ?? rec.id;
        (forms.probestunden_buchungen.set as (k: string, v: unknown, l?: string) => void)('probestundenzeit', rec.id, name);
        prefillFrom('probestundenzeit', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: ProbestundeTelefonischBuchenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: ProbestundeTelefonischBuchenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'probestunde-telefonisch-buchen' as const,
    draftKey: 'probestunde-telefonisch-buchen' as const,    entity: 'probestunden_buchungen' as const,
    form: probestunden_buchungen,
    forms, formList, picks, submit, steps,    reviewStep: PROBESTUNDETELEFONISCHBUCHEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type ProbestundeTelefonischBuchenFlow = ReturnType<typeof useProbestundeTelefonischBuchenFlow>;
