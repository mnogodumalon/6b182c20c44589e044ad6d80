import { useMemo, useState } from 'react';
import { format, parseISO, addMinutes, startOfWeek, endOfWeek, isBefore, isWithinInterval, differenceInDays } from 'date-fns';
import { IconAlertTriangle, IconCalendarPlus, IconChecklist, IconPlus, IconBeach } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedProbestundenBuchungen } from '@/types/enriched';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { useClock, gruss, namen } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { CalendarWidget, useCalendar, type CalendarEvent, type CalendarTone } from '@/components/widgets/CalendarWidget';

type Filter = 'all' | 'neu';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { sperrzeitraeume } = data;
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'probestundenBuchungen') return undefined;
      const r = top.record as EnrichedProbestundenBuchungen;
      if (r.fields.stattgefunden == null) {
        const go = flowActionFor('probestunden_buchungen', 'stattgefunden', r.record_id, 'true');
        return go ? { label: tx('Probestunde auswerten'), onClick: go } : undefined;
      }
      if (r.fields.stattgefunden && r.fields.vertrag_erfolgt == null) {
        const go = flowActionFor('probestunden_buchungen', 'vertrag_erfolgt', r.record_id, 'true');
        return go ? { label: tx('Vertrag erfolgt'), onClick: go } : undefined;
      }
      return undefined;
    },
  });
  const buchungen = crud.enriched.probestundenBuchungen as EnrichedProbestundenBuchungen[];
  const clock = useClock();
  const cal = useCalendar({ initialView: 'week' });
  const [filter, setFilter] = useState<Filter>('all');
  const [teacher, setTeacher] = useState<string>('all');

  const nameOf = (b: EnrichedProbestundenBuchungen) =>
    `${b.fields.schueler_vorname ?? ''} ${b.fields.schueler_nachname ?? ''}`.trim() || tx('Ohne Namen');
  const startOf = (b: EnrichedProbestundenBuchungen) => (b.fields.termin ? parseISO(b.fields.termin) : null);

  const withTermin = useMemo(
    () => buchungen.filter(b => b.fields.termin).sort((a, b) => (a.fields.termin! < b.fields.termin! ? -1 : 1)),
    [buchungen],
  );
  const past = withTermin.filter(b => isBefore(parseISO(b.fields.termin!), clock));
  const unmarked = past.filter(b => b.fields.stattgefunden == null);
  const contractOpen = past.filter(b => b.fields.stattgefunden === true && b.fields.vertrag_erfolgt == null);
  const held = past.filter(b => b.fields.stattgefunden === true);
  const signed = held.filter(b => b.fields.vertrag_erfolgt === true);
  const quote = held.length > 0 ? Math.round((signed.length / held.length) * 100) : 0;
  const isNew = (b: EnrichedProbestundenBuchungen) => !!b.createdat && differenceInDays(clock, parseISO(b.createdat)) < 7;
  const neu = buchungen.filter(isNew);
  const upcoming = withTermin.filter(b => !isBefore(parseISO(b.fields.termin!), clock));

  // Teacher axis: ONE control (chips), counts for the week visible in the calendar
  const weekRange = { start: startOfWeek(cal.cursor, { weekStartsOn: 1 }), end: endOfWeek(cal.cursor, { weekStartsOn: 1 }) };
  const teachers = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of buchungen) {
      const id = extractRecordId(b.fields.lehrkraft);
      if (id) m.set(id, b.lehrkraftName || tx('Ohne Lehrkraft'));
    }
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [buchungen]);
  const weekCount = (id: string) =>
    withTermin.filter(b => extractRecordId(b.fields.lehrkraft) === id && isWithinInterval(parseISO(b.fields.termin!), weekRange)).length;

  const toneOf = (b: EnrichedProbestundenBuchungen): CalendarTone => {
    if (b.fields.vertrag_erfolgt) return 'success';
    const d = startOf(b)!;
    if (isBefore(d, clock)) return b.fields.stattgefunden == null ? 'warning' : 'default';
    return 'primary';
  };

  const events = useMemo<CalendarEvent[]>(
    () =>
      withTermin
        .filter(b => (teacher === 'all' || extractRecordId(b.fields.lehrkraft) === teacher) && (filter === 'all' || isNew(b)))
        .map(b => ({
          id: `buchung:${b.record_id}`,
          start: b.fields.termin!,
          end: format(addMinutes(parseISO(b.fields.termin!), 30), "yyyy-MM-dd'T'HH:mm"),
          title: nameOf(b),
          subtitle: `${b.lehrkraftName} · ${b.fields.instrument?.label ?? ''}`,
          tone: toneOf(b),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [withTermin, teacher, filter, clock],
  );

  // One write path for the "next step" of a booking (hero, work lists, overlay footer)
  const stepFor = (b: EnrichedProbestundenBuchungen, kind: 'held' | 'contract') =>
    kind === 'held'
      ? flowActionFor('probestunden_buchungen', 'stattgefunden', b.record_id, 'true')
      : flowActionFor('probestunden_buchungen', 'vertrag_erfolgt', b.record_id, 'true');

  const byId = (id: string) => buchungen.find(b => b.record_id === id);
  const when = (b: EnrichedProbestundenBuchungen) => format(parseISO(b.fields.termin!), 'EEE dd.MM. HH:mm', { locale: dateFnsLocale() });

  const todayKey = format(clock, 'yyyy-MM-dd');
  const today = upcoming.filter(b => b.fields.termin!.slice(0, 10) === todayKey);
  const comingHolidays = sperrzeitraeume
    .filter(s => s.fields.enddatum && s.fields.enddatum >= todayKey)
    .sort((a, b) => ((a.fields.startdatum ?? '') < (b.fields.startdatum ?? '') ? -1 : 1))
    .slice(0, 5);

  let context: string;
  if (unmarked.length > 0) {
    context = tx`${namen(unmarked.map(nameOf))} — bitte noch markieren, ob die Probestunde stattgefunden hat.`;
  } else if (today.length > 0) {
    context = tx`Heute kommen ${namen(today.map(nameOf))} zur Probestunde.`;
  } else if (upcoming.length > 0) {
    context = tx`Nächste Probestunde: ${nameOf(upcoming[0])} bei ${upcoming[0].lehrkraftName}, ${when(upcoming[0])}.`;
  } else if (contractOpen.length > 0) {
    context = tx`Bei ${namen(contractOpen.map(nameOf))} fehlt noch die Vertragsangabe.`;
  } else {
    context = tx`Aktuell sind keine Probestunden geplant.`;
  }

  const first = unmarked[0];
  const heroAction = first
    ? { label: tx('Hat stattgefunden'), onClick: stepFor(first, 'held') ?? (() => crud.probestundenBuchungen.openDetail(first)) }
    : null;

  const canCreate = crud.probestundenBuchungen.canWrite;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <a href="#/intents/probestunde-telefonisch-buchen">
              <IconCalendarPlus size={16} className="shrink-0" />
              {tx('Probestunde buchen')}
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href="#/intents/probestunde-abschliessen">
              <IconChecklist size={16} className="shrink-0" />
              {tx('Probestunde auswerten')}
            </a>
          </Button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          buchungen.length === 0 ? (
            <HeroBanner
              icon={<IconCalendarPlus size={18} />}
              action={{ label: tx('Erste Probestunde eintragen'), onClick: () => crud.probestundenBuchungen.openCreate({}) }}
            >
              {tx('Noch keine Probestunden gebucht — lege die Lehrkräfte und Zeiten an oder trage die erste Buchung ein.')}
            </HeroBanner>
          ) : unmarked.length > 0 && heroAction ? (
            <HeroBanner icon={<IconAlertTriangle size={18} />} action={heroAction}>
              <b>{namen(unmarked.map(nameOf))}</b>{' '}
              {unmarked.length === 1
                ? tx`— Probestunde bei ${first.lehrkraftName} am ${formatDate(first.fields.termin)} ist vorbei, aber noch nicht markiert.`
                : tx`— ${countOf('probestunden_buchungen', unmarked.length, appLabel('probestunden_buchungen'))} sind vorbei, aber noch nicht markiert.`}
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Neue Buchungen (7 Tage)')}
              value={neu.length}
              onClick={() => setFilter(f => (f === 'neu' ? 'all' : 'neu'))}
              active={filter === 'neu'}
            />
            <StatStripItem
              title={tx('Quote Probestunde → Vertrag')}
              value={`${quote} %`}
              tone={held.length > 0 && quote >= 50 ? 'success' : 'default'}
            />
            <StatStripItem title={tx('Stattgefunden / Vertrag')} value={`${held.length} / ${signed.length}`} />
          </StatStrip>
        }
        primary={
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={teacher === 'all' ? 'default' : 'outline'} onClick={() => setTeacher('all')}>
                {tx('Alle Lehrkräfte')}
              </Button>
              {teachers.map(([id, name]) => (
                <Button key={id} size="sm" variant={teacher === id ? 'default' : 'outline'} onClick={() => setTeacher(t => (t === id ? 'all' : id))}>
                  {name} · {weekCount(id)}
                </Button>
              ))}
            </div>
            <CalendarWidget
              events={events}
              view={cal.view}
              referenceDate={cal.cursor}
              locale={dateFnsLocale()}
              onViewChange={cal.setView}
              onCursorChange={cal.setCursor}
              weekDays={7}
              dayStartHour={8}
              dayEndHour={21}
              onEventClick={ev => {
                const b = byId(ev.id.split(':')[1] ?? '');
                if (b) crud.probestundenBuchungen.openDetail(b);
              }}
              onEmptyClick={canCreate ? (d => crud.probestundenBuchungen.openCreate({ termin: format(d, "yyyy-MM-dd'T'HH:mm") })) : undefined}
            />
          </div>
        }
        aside={
          <>
            <WorkList
              title={tx('Noch nicht markiert')}
              items={unmarked.map(b => ({
                id: b.record_id,
                title: nameOf(b),
                secondLine: (
                  <>
                    <span className="font-medium text-amber-600">{tx('Ergebnis offen')}</span>
                    <span className="text-muted-foreground"> · {b.lehrkraftName} · {when(b)}</span>
                  </>
                ),
                action: (() => {
                  const go = stepFor(b, 'held');
                  return go ? { label: tx('✓ Hat stattgefunden'), onClick: go } : undefined;
                })(),
              }))}
              onItemClick={id => { const b = byId(id); if (b) crud.probestundenBuchungen.openDetail(b); }}
              empty={{ text: upcoming[0] ? tx`Alles markiert — nächste Probestunde: ${nameOf(upcoming[0])}, ${when(upcoming[0])}` : tx('Alles markiert.') }}
            />
            <WorkList
              title={tx('Vertrag noch offen')}
              items={contractOpen.map(b => ({
                id: b.record_id,
                title: nameOf(b),
                secondLine: (
                  <>
                    <span className="font-medium text-primary">{tx('Stattgefunden')}</span>
                    <span className="text-muted-foreground"> · {b.lehrkraftName} · {when(b)}</span>
                  </>
                ),
                action: (() => {
                  const go = stepFor(b, 'contract');
                  return go ? { label: tx('✓ Vertrag erfolgt'), onClick: go } : undefined;
                })(),
              }))}
              onItemClick={id => { const b = byId(id); if (b) crud.probestundenBuchungen.openDetail(b); }}
              empty={{ text: tx('Keine offenen Vertragsfragen.') }}
            />
            <div className="rounded-2xl border bg-card p-4 overflow-hidden">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{tx('Kommende Ferien & Sperrzeiten')}</h2>
                {crud.sperrzeitraeume.canWrite && (
                  <Button size="sm" variant="outline" onClick={() => crud.sperrzeitraeume.openCreate({})} aria-label={tx('Sperrzeitraum anlegen')}>
                    <IconPlus size={16} />
                  </Button>
                )}
              </div>
              {comingHolidays.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tx('Keine kommenden Sperrzeiträume eingetragen.')}</p>
              ) : (
                <ul className="space-y-2">
                  {comingHolidays.map(s => (
                    <li key={s.record_id}>
                      <button type="button" className="flex w-full min-w-0 items-center gap-2 text-left" onClick={() => crud.sperrzeitraeume.openDetail(s)}>
                        <IconBeach size={16} className="shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.fields.bezeichnung}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatDate(s.fields.startdatum)} – {formatDate(s.fields.enddatum)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
