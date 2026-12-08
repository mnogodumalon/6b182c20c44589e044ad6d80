import { useEffect, useRef, type ReactNode } from 'react';
import { IconLoader2, IconMusic, IconArrowLeft } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { tx } from '@/i18n';
import { fieldText, type JourneyRecord } from '@/lib/journey';
import { useProbestundeBuchenPage } from '@/lib/journey/pages/ProbestundeBuchen';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { ChoiceGroup } from '@/components/blocks/ChoiceGroup';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessCard } from '@/components/blocks/SuccessStep';
import { PublicShell } from '@/components/PublicShell';
import { CustomSlot } from '@/components/public/CustomSlot';

export default function ProbestundeBuchenView() {
  const page = useProbestundeBuchenPage();
  const e = page.entry;
  const thanksRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (page.state === 'sent') thanksRef.current?.focus?.();
  }, [page.state]);

  if (page.state === 'loading') return <PublicShell loading />;
  if (page.state === 'unavailable') {
    return (
      <PublicShell>
        <div className="flex flex-col items-start gap-3" role="alert">
          <p className="text-sm">{tx('Die Seite konnte gerade nicht geladen werden.')}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={page.retry}>{tx('Erneut versuchen')}</Button>
        </div>
      </PublicShell>
    );
  }
  if (page.state === 'missing-link') {
    return (
      <PublicShell>
        <p className="text-sm" role="alert" data-public-link-invalid="">
          {tx('Dieser Link ist unvollständig. Bitte öffne den Link, den du bekommen hast.')}
        </p>
      </PublicShell>
    );
  }

  const W = e.wizard;
  const S = e.spec.subject;
  const titleOf = (r: JourneyRecord): string => (S && S.title ? fieldText(r, S.title) : '') || '—';
  const blocks = page.lists.sperrzeitraeume?.records ?? [];

  const subject = (): ReactNode => {
    if (!e.needsPick) return null;
    const open = e.tried && !e.subject;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium" id="lehrkraft-label">{tx('Wähle deine Lehrkraft')}</p>
        <div role="radiogroup" aria-labelledby="lehrkraft-label" aria-required="true" aria-invalid={open || undefined}
          className={`grid gap-2 sm:grid-cols-2 ${open ? 'rounded-2xl ring-2 ring-destructive/40 ring-offset-2 ring-offset-background' : ''}`}>
          {e.subjects.map(r => {
            const on = e.picked === r.id;
            return (
              <button key={r.id} type="button" role="radio" aria-checked={on} onClick={() => e.pick(r.id)}
                className={`min-h-11 min-w-11 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${on ? 'border-primary bg-accent' : 'border-border bg-card hover:border-foreground/40'}`}>
                <span className="block font-semibold leading-snug">{titleOf(r)}</span>
              </button>
            );
          })}
        </div>
        {open ? <p role="alert" className="text-sm text-destructive">{tx('Bitte wähle zuerst eine Lehrkraft aus.')}</p> : null}
      </div>
    );
  };

  const fieldGrid = (keys: string[]): ReactNode => (
    <div className="grid gap-3 sm:grid-cols-2" data-entry-fields="">
      {keys.map(k => {
        if (!e.fields.includes(k)) return null;
        const fb = e.fieldBlock(k);
        const drawn = ((): ReactNode => {
          const pk = e.pickOf(k);
          if (pk) {
            return (
              <Field key={k} form={e.form} name={k} className="sm:col-span-2">
                <ChoiceGroup id={pk.id} value={pk.value} onChange={pk.onChange} invalid={pk.invalid} options={pk.options} required={pk.required ?? true} />
                {pk.note ? <p className="mt-1 text-sm text-[var(--text-subtle)]">{pk.note}</p> : null}
              </Field>
            );
          }
          const kind = e.form.rules[k]?.kind;
          const wide = kind === 'textarea' || kind === 'lookup' || kind === 'bool' || kind === 'geo' || kind === 'file';
          return <Bound key={k} form={e.form} name={k} className={wide ? 'sm:col-span-2' : undefined} rows={4} />;
        })();
        return fb ? <div key={k} className="sm:col-span-2"><CustomSlot slot={`probestunde-buchen/${fb.id}`} contract={fb} fallback={drawn} /></div> : drawn;
      })}
    </div>
  );

  let body: ReactNode;
  if (e.uncertain && page.state !== 'sent') {
    body = (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-sm">{e.uncertain}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={page.retry}>{tx('Neu laden')}</Button>
      </div>
    );
  } else if (page.state === 'empty') {
    body = (
      <div className="flex flex-col items-start gap-3" data-entry-state="empty">
        <p className="text-sm text-muted-foreground">{tx('Gerade gibt es keine freien Probestunden. Schau später noch einmal vorbei.')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={page.retry}>{tx('Neu laden')}</Button>
      </div>
    );
  } else if (page.state === 'sent') {
    body = (
      <SuccessCard focusRef={thanksRef} tabIndex={-1} className="outline-none" role="status"
        heading={tx('Danke — deine Probestunde ist gebucht.')}
        rows={[...(e.subject ? [{ key: 'subject', label: tx('Lehrkraft'), value: titleOf(e.subject) }] : []),
          ...e.sent.map(row => ({ key: row.key, label: row.label, value: row.value }))]} rowsProps={{ 'data-entry-sent': '' }}
        actions={(
          <Button type="button" variant="outline" className="min-h-11" onClick={e.another} data-journey-again="">
            {tx('Weitere Probestunde buchen')}
          </Button>
        )} />
    );
  } else if (W) {
    const sendError = e.submit.error ? (
      <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{e.submit.error.message}</p>
    ) : null;
    const blocked = e.blocked && !(e.needsPick && !e.subject) ? (
      <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" data-entry-blocked="">{e.blocked}</p>
    ) : null;
    body = (
      <div className="flex flex-col gap-6">
        {blocks.length > 0 ? (
          <section className="flex flex-col gap-1 rounded-2xl border border-border bg-muted/40 p-4 text-sm">
            <h2 className="font-semibold">{tx('Keine Probestunden in diesen Zeiten')}</h2>
            <ul className="flex flex-col gap-0.5 text-[var(--text-subtle)]">
              {blocks.map(r => <li key={r.id}>{page.lists.sperrzeitraeume.text(r, 'bezeichnung')}</li>)}
            </ul>
          </section>
        ) : null}
        <IntentWizardShell currentStep={W.step} onStepChange={W.go} forms={[e.form]} draftKey={W.draftKey} back={false} surface="plain"
          answers={e.needsPick && e.subject ? [{ key: 'subject', label: tx('Lehrkraft'), value: titleOf(e.subject), step: W.pickStep }] : undefined}>
          {W.steps.map((keys, i) => {
            const n = i + 1;
            const titles = [tx('Instrument & Termin'), tx('Zum Schüler'), tx('Kontakt')];
            const isPick = n === W.pickStep && e.needsPick;
            return (
              <WizardStep key={`step-${n}`} label={titles[i] ?? tx('Schritt {n}').replace('{n}', String(n))}>
                <form noValidate className="flex flex-col gap-4" data-entry-step={n}
                  onSubmit={ev => { ev.preventDefault(); ev.currentTarget.querySelector<HTMLButtonElement>('[data-journey-next]')?.click(); }}>
                  {isPick ? (
                    <>
                      {fieldGrid(keys.slice(0, 1))}
                      {subject()}
                      {fieldGrid(keys.slice(1))}
                    </>
                  ) : fieldGrid(keys)}
                  <StepNav onNext={W.check} nextStepLabel={n === W.steps.length ? tx('Prüfen') : undefined} />
                </form>
              </WizardStep>
            );
          })}
          <WizardStep key="review" label={tx('Prüfen')}>
            <div className="flex flex-col gap-4">
              <SummaryStep
                forms={[e.form]}
                submit={e.submit}
                variants={[{ id: 'send', label: tx('Probestunde buchen'), confirm: () => e.send() }]}
                items={e.subject ? [{ key: 'subject', label: tx('Lehrkraft'), value: titleOf(e.subject), ...(e.needsPick ? { step: W.pickStep } : {}) }] : []}
              />
              {blocked}
              {sendError}
              <div>
                <Button type="button" variant="ghost" className="min-h-11 gap-1.5" onClick={() => W.go(W.steps.length)} data-journey-back="">
                  <IconArrowLeft size={16} aria-hidden="true" />{tx('Zurück')}
                </Button>
              </div>
            </div>
          </WizardStep>
        </IntentWizardShell>
      </div>
    );
  } else {
    body = null;
  }

  return (
    <PublicShell title={page.heading} description={page.lead || undefined}>
      {body}
    </PublicShell>
  );
}

export { IconMusic, IconLoader2 };
