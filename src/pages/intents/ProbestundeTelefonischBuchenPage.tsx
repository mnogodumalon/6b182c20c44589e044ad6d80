/**
 * Probestunde telefonisch buchen — 7-Schritt-Wizard für das Büro.
 * Steps: 1) Instrument → 2) Lehrkraft → 3) Wochentermin & Datum → 4) Schülerdaten →
 *        5) Bisher gespielt (nur fortgeschritten) → 6) Erziehungsberechtigte (nur unter 18) → 7) Prüfen & buchen.
 * Reads: lehrkraefte, probestundenzeiten, sperrzeitraeume, probestunden_buchungen (belegte Termine).
 * Writes: probestunden_buchungen (über den Flow-Hook, inkl. Prüfungen vor dem Speichern).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, Field, StepNav, SummaryStep, SuccessStep.
 */
import { useRef } from 'react';
import { addDays, addHours, differenceInYears, format, getDay, parseISO, startOfDay } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldDate, fieldLookup, fieldLookups, fieldRef, fieldText, useLiveList } from '@/lib/journey';
import { useProbestundeTelefonischBuchenFlow } from '@/lib/journey/flows/ProbestundeTelefonischBuchen';
import { dateFnsLocale, tx } from '@/i18n';
import { useState } from 'react';

const WEEKDAYS: Record<string, number> = { montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6 };
const FORM_FORMAT = "yyyy-MM-dd'T'HH:mm";

function parseTime(text: string): { h: number; m: number } | null {
  const hit = /(\d{1,2})(?:[:.](\d{2}))?/.exec(text);
  if (!hit) return null;
  return { h: Number(hit[1]), m: Number(hit[2] ?? 0) };
}

function safeParse(v: unknown): Date | null {
  if (typeof v !== 'string' || !v) return null;
  const d = parseISO(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function minAgeOf(instrument: string): number {
  return instrument === 'schlagzeug' ? 8 : 5;
}

export default function ProbestundeTelefonischBuchenPage() {
  const [step, setStep] = useState(1);
  // the check below runs at submit time; it reads the form through this ref (set after the hook returned)
  const formRef = useRef<{ get(key: string): unknown } | null>(null);

  const ageProblem = (): string | null => {
    const f = formRef.current;
    if (!f) return null;
    const birth = safeParse(f.get('geburtsdatum'));
    const termin = safeParse(f.get('termin'));
    if (!birth || !termin) return null;
    const min = minAgeOf(String(f.get('instrument') ?? ''));
    return differenceInYears(termin, birth) < min
      ? tx('Mindestalter: Schlagzeug 8 Jahre, alle anderen Instrumente 5 Jahre.')
      : null;
  };

  const flow = useProbestundeTelefonischBuchenFlow({
    steps: {
      instrument: 1, lehrkraft: 2, probestundenzeit: 3, termin: 3,
      schueler_vorname: 4, schueler_nachname: 4, geburtsdatum: 4, vorkenntnisse: 4, email: 4, telefon: 4,
      bisher_gespielt: 5, eb_vorname: 6, eb_nachname: 6, einverstaendnis: 6,
    },
    items: {
      lehrkraft: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: fieldLookups(r, 'instrumente').map(i => i.label).join(', '),
      }),
      probestundenzeit: r => ({
        id: r.id,
        title: `${fieldLookup(r, 'wochentag')?.label ?? ''} ${fieldText(r, 'startzeit')}`.trim(),
      }),
    },
    where: {
      lehrkraft: r => {
        const wanted = String(formRef.current?.get('instrument') ?? '');
        return !wanted || fieldLookups(r, 'instrumente').some(i => i.key === wanted);
      },
      probestundenzeit: r => {
        const teacher = formRef.current?.get('lehrkraft');
        return typeof teacher !== 'string' || !teacher || fieldRef(r, 'lehrkraft') === teacher;
      },
    },
    check: async ctx => {
      const f = formRef.current;
      if (!f) return null;
      const termin = safeParse(f.get('termin'));
      if (termin) {
        const now = new Date();
        if (termin < addHours(now, 48) || termin > addDays(startOfDay(now), 43)) {
          return tx('Buchungen sind frühestens 48 Stunden vorher und höchstens 6 Wochen im Voraus möglich.');
        }
      }
      const existing = await ctx.port.list('probestunden_buchungen', { limit: 500 });
      const terminKey = typeof f.get('termin') === 'string' ? String(f.get('termin')).slice(0, 16) : '';
      if (terminKey && existing.some(r => String(r.fields.termin ?? '').slice(0, 16) === terminKey)) {
        return tx('Dieser Termin ist bereits vergeben.');
      }
      const age = ageProblem();
      if (age) return age;
      const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
      const first = norm(f.get('schueler_vorname'));
      const last = norm(f.get('schueler_nachname'));
      const instrument = String(f.get('instrument') ?? '');
      if (first && last && existing.some(r =>
        norm(r.fields.schueler_vorname) === first && norm(r.fields.schueler_nachname) === last
        && fieldLookup(r, 'instrument')?.key === instrument)) {
        return tx('Für dieses Kind gab es bereits eine Probestunde auf diesem Instrument.');
      }
      return null;
    },
  });
  formRef.current = flow.form;

  const sperren = useLiveList(flow.port, 'sperrzeitraeume', { intervalMs: 0 });
  const buchungen = useLiveList(flow.port, 'probestunden_buchungen', { intervalMs: 0 });
  const termin = flow.form.input<string>('termin');
  const slotPick = flow.pick('probestundenzeit');

  const slot = slotPick.selectedId ? flow.picks.probestundenzeit.recordOf(slotPick.selectedId) : undefined;
  const weekday = slot ? WEEKDAYS[fieldLookup(slot, 'wochentag')?.key ?? ''] : undefined;
  const time = slot ? parseTime(fieldText(slot, 'startzeit')) : null;

  const takenTermine = new Set(buchungen.records.map(r => String(r.fields.termin ?? '').slice(0, 16)));
  const isBlocked = (day: string) => sperren.records.some(r => {
    const from = fieldDate(r, 'startdatum');
    const to = fieldDate(r, 'enddatum');
    return !!from && !!to && day >= from.slice(0, 10) && day <= to.slice(0, 10);
  });

  const now = new Date();
  const earliest = addHours(now, 48);
  const latest = addDays(startOfDay(now), 43);
  const dates: Array<{ value: string; label: string; problem: string | null }> = [];
  if (weekday !== undefined && time) {
    for (let i = 0; i <= 42; i++) {
      const day = addDays(startOfDay(now), i);
      if (getDay(day) !== weekday) continue;
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.m);
      if (at < earliest || at > latest) continue;
      const value = format(at, FORM_FORMAT);
      const problem = isBlocked(format(day, 'yyyy-MM-dd'))
        ? tx('Ferien/Feiertag')
        : takenTermine.has(value) ? tx('vergeben') : null;
      dates.push({ value, label: format(at, 'EEE, dd.MM.yyyy', { locale: dateFnsLocale() }), problem });
    }
  }

  const terminDate = safeParse(flow.form.get('termin'));
  const birthDate = safeParse(flow.form.get('geburtsdatum'));
  const isMinor = !!birthDate && differenceInYears(terminDate ?? new Date(), birthDate) < 18;
  const isAdvanced = String(flow.form.get('vorkenntnisse') ?? '') === 'fortgeschritten';

  const checkStudent = (): boolean | string => {
    if (!flow.validateStep(4)) return false;
    return ageProblem() ?? true;
  };
  const checkGuardian = (): boolean | string => {
    if (!flow.validateStep(6)) return false;
    if (!String(flow.form.get('eb_vorname') ?? '').trim() || !String(flow.form.get('eb_nachname') ?? '').trim()) {
      return tx('Bitte Vor- und Nachname des Erziehungsberechtigten angeben.');
    }
    if (flow.form.get('einverstaendnis') !== true) {
      return tx('Bei Schülern unter 18 ist das Einverständnis der Erziehungsberechtigten nötig.');
    }
    return true;
  };

  return (
    <IntentWizardShell
      title={tx('Probestunde telefonisch buchen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Kostenlose 30-Minuten-Probestunde für Interessierte buchen — mit denselben Regeln wie online.'),
        needs: [tx('Instrument-Wunsch'), tx('Name und Geburtsdatum des Schülers'), tx('E-Mail und Telefon')],
      }}
    >
      <WizardStep label={tx('Instrument')} description={tx('Welches Instrument möchte die interessierte Person ausprobieren?')}>
        <Bound form={flow.forms.probestunden_buchungen} name="instrument" />
        <StepNav onNext={() => flow.validateStep(1)} nextStepLabel={tx('Lehrkraft')} />
      </WizardStep>

      <WizardStep label={tx('Lehrkraft')} description={tx('Nur aktive Lehrkräfte, die dieses Instrument unterrichten.')} needs={['instrument']}>
        <EntitySelectStep
          {...flow.picks.lehrkraft.select}
          {...flow.pick('lehrkraft')}
          searchPlaceholder={tx('Name der Lehrkraft …')}
          emptyText={tx('Für dieses Instrument ist keine aktive Lehrkraft eingetragen.')}
        />
      </WizardStep>

      <WizardStep label={tx('Termin')} description={tx('Freien Wochentermin der Lehrkraft wählen, dann das Datum festlegen.')} needs={['lehrkraft']}>
        <div className="space-y-4">
          <EntitySelectStep
            {...flow.picks.probestundenzeit.select}
            {...slotPick}
            onSelect={id => {
              if (id !== slotPick.selectedId) termin.clear();
              slotPick.onSelect(id);
            }}
            emptyText={tx('Diese Lehrkraft hat noch keine Probestundenzeiten.')}
          />
          <Field form={flow.forms.probestunden_buchungen} name="termin">
              {!slot ? (
                <p id={termin.id} tabIndex={-1} className="text-sm text-muted-foreground">
                  {tx('Wähle zuerst einen Wochentermin, dann erscheinen die freien Daten.')}
                </p>
              ) : dates.length === 0 ? (
                <p id={termin.id} tabIndex={-1} className="text-sm text-muted-foreground">
                  {tx('In den nächsten 6 Wochen gibt es keinen buchbaren Termin an diesem Wochentag.')}
                </p>
              ) : (
                <div id={termin.id} tabIndex={-1} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {dates.map(d => {
                    const active = termin.value === d.value;
                    return (
                      <button
                        key={d.value}
                        type="button"
                        disabled={!!d.problem}
                        onClick={() => termin.choose(d.value, d.label)}
                        className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : d.problem
                              ? 'border-border bg-muted text-muted-foreground line-through'
                              : 'border-border bg-card text-foreground hover:bg-muted'
                        }`}
                      >
                        <span className="truncate">{d.label}</span>
                        <span className="shrink-0 text-xs">{d.problem ?? (time ? `${String(time.h).padStart(2, '0')}:${String(time.m).padStart(2, '0')}` : '')}</span>
                      </button>
                    );
                  })}
                </div>
              )}
          </Field>
          <StepNav onNext={() => flow.validateStep(3)} nextStepLabel={tx('Schülerdaten')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Schüler')} description={tx('Wer kommt zur Probestunde? Kontaktdaten für Rückfragen.')} needs={['termin']}>
        <div className="space-y-4">
          <Bound form={flow.forms.probestunden_buchungen} name="schueler_vorname" />
          <Bound form={flow.forms.probestunden_buchungen} name="schueler_nachname" />
          <Bound form={flow.forms.probestunden_buchungen} name="geburtsdatum" />
          <Bound form={flow.forms.probestunden_buchungen} name="vorkenntnisse" />
          <Bound form={flow.forms.probestunden_buchungen} name="email" />
          <Bound form={flow.forms.probestunden_buchungen} name="telefon" />
          <StepNav onNext={checkStudent} nextStepLabel={tx('Weiter')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Bisher gespielt')} description={tx('Was hat der Schüler bisher gespielt?')} enabledIf={isAdvanced}>
        <Bound form={flow.forms.probestunden_buchungen} name="bisher_gespielt" rows={4} />
        <StepNav onNext={() => flow.validateStep(5)} nextStepLabel={tx('Weiter')} />
      </WizardStep>

      <WizardStep label={tx('Erziehungsberechtigte')} description={tx('Der Schüler ist unter 18 — Erziehungsberechtigte und Einverständnis erfassen.')} enabledIf={isMinor}>
        <div className="space-y-4">
          <Bound form={flow.forms.probestunden_buchungen} name="eb_vorname" />
          <Bound form={flow.forms.probestunden_buchungen} name="eb_nachname" />
          <Bound form={flow.forms.probestunden_buchungen} name="einverstaendnis" />
          <StepNav onNext={checkGuardian} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Die Probestunde wird gebucht. Nach dem Termin kannst du sie auswerten.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Probestunde auswerten'), href: '#/intents/probestunde-abschliessen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
