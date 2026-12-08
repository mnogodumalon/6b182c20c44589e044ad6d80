/**
 * Probestunde auswerten — 4-Schritt-Wizard.
 * Steps: 1) Vergangene Probestunde wählen → 2) Stattgefunden? → 3) Vertrag zustande gekommen? → 4) Prüfen & abschließen.
 * Reads: probestunden_buchungen (Spalten Schüler, Instrument, Lehrkraft, Termin). Writes: probestunden_buchungen (stattgefunden, vertrag_erfolgt — Update).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate, nowIso } from '@/lib/journey';
import { useProbestundeAbschliessenFlow } from '@/lib/journey/flows/ProbestundeAbschliessen';
import { tx } from '@/i18n';

export default function ProbestundeAbschliessenPage() {
  const [step, setStep] = useState(1);
  const flow = useProbestundeAbschliessenFlow({
    steps: { probestunden_buchungen: 1, stattgefunden: 2, vertrag_erfolgt: 3 },
    items: {
      probestunden_buchungen: (r, ctx) => {
        const termin = fieldDate(r, 'termin');
        const when = termin ? format(parseISO(termin), 'dd.MM.yyyy HH:mm') : '';
        const parts = [fieldLookup(r, 'instrument')?.label, ctx.ref('lehrkraft'), when].filter(Boolean);
        return {
          id: r.id,
          title: `${fieldText(r, 'schueler_vorname')} ${fieldText(r, 'schueler_nachname')}`.trim(),
          subtitle: parts.join(' · '),
        };
      },
    },
    where: {
      probestunden_buchungen: r => {
        const termin = fieldDate(r, 'termin');
        const unmarked = r.fields.stattgefunden !== true && r.fields.vertrag_erfolgt !== true;
        return unmarked && !!termin && termin <= nowIso();
      },
    },
  });

  const form = flow.forms.probestunden_buchungen;

  return (
    <IntentWizardShell
      title={tx('Probestunde auswerten')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Markiere nach dem Termin, ob die Probestunde stattgefunden hat und ob ein Vertrag zustande kam.'),
        needs: [tx('Name des Schülers oder Termin der Probestunde')],
      }}
    >
      <WizardStep label={tx('Probestunde')} description={tx('Welche vergangene Probestunde möchtest du auswerten?')}>
        <EntitySelectStep
          {...flow.picks.probestunden_buchungen.select}
          {...flow.pick('probestunden_buchungen')}
          searchPlaceholder={tx('Name des Schülers …')}
          emptyText={tx('Keine vergangene Probestunde wartet auf eine Markierung.')}
        />
      </WizardStep>
      <WizardStep
        label={tx('Stattgefunden')}
        description={tx('Hat die Probestunde wirklich stattgefunden?')}
        needs={['probestunden_buchungen']}
      >
        <div className="space-y-4">
          <Bound form={form} name="stattgefunden" />
          <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Vertrag')} />
        </div>
      </WizardStep>
      <WizardStep
        label={tx('Vertrag')}
        description={tx('Kam nach der Probestunde ein Vertrag zustande?')}
        needs={['probestunden_buchungen']}
      >
        <div className="space-y-4">
          <Bound form={form} name="vertrag_erfolgt" />
          <StepNav onBack={() => setStep(2)} onNext={() => flow.validateStep(3)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')} needs={['probestunden_buchungen']}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            whatHappensNext={tx('Die Probestunde wird in der Buchungsliste entsprechend markiert.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Nächste Probestunde auswerten'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Probestunde für Interessierte buchen'), href: '#/intents/probestunde-telefonisch-buchen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
