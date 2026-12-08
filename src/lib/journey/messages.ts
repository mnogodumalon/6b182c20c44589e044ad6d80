/**
 * Required-field messages — WRITTEN BY THE BUILD AGENT, never by a heuristic.
 *
 * The layer knows two things about an empty required field: that it is
 * required and what its label is. Out of that it can only say „„Anreise" ist
 * ein Pflichtfeld". What the person should do instead („Bitte einen Gast
 * auswählen.") is meaning, and meaning is the agent's: the Phase-2 orchestrator
 * writes one short instruction per required field — what is needed, not why — to
 * `.intents-staging/messages.json`, the integration step validates it against
 * the app metadata and renders it into the block below. Scaffold updates keep
 * the block. Do not edit outside the markers.
 *
 * Every door reads this and nothing else: `useStepForm` (flows and public
 * pages), the generated {Entity}Dialog and the public form's server-error line.
 * A field without a sentence falls back to the label sentence — never to a
 * bare „Dieses Feld ist erforderlich".
 *
 * Required fields per entity (from the base view):
 *   - lehrkraefte: vorname (Vorname), nachname (Nachname), instrumente (Unterrichtete Instrumente)
 *   - probestundenzeiten: lehrkraft (Lehrkraft), wochentag (Wochentag), startzeit (Startzeit)
 *   - sperrzeitraeume: bezeichnung (Bezeichnung), startdatum (Startdatum), enddatum (Enddatum)
 *   - probestunden_buchungen: instrument (Instrument), lehrkraft (Lehrkraft), probestundenzeit (Freier Wochentermin), termin (Termin der Probestunde), schueler_vorname (Vorname des Schülers), schueler_nachname (Nachname des Schülers), geburtsdatum (Geburtsdatum), vorkenntnisse (Vorkenntnisse), email (E-Mail), telefon (Telefon)
 */
import { t, tx } from '@/i18n';
import { labelOf, type EntityKey } from './rules';

/** The writable fields of each entity — the keys a message may address (generated). */
export interface MessageFields {
  "lehrkraefte": "vorname" | "nachname" | "instrumente" | "email" | "aktiv";
  "probestundenzeiten": "lehrkraft" | "wochentag" | "startzeit";
  "sperrzeitraeume": "bezeichnung" | "startdatum" | "enddatum";
  "probestunden_buchungen": "instrument" | "lehrkraft" | "probestundenzeit" | "termin" | "schueler_vorname" | "schueler_nachname" | "geburtsdatum" | "vorkenntnisse" | "bisher_gespielt" | "email" | "telefon" | "eb_vorname" | "eb_nachname" | "einverstaendnis" | "stattgefunden" | "vertrag_erfolgt";
}
export type MessageFieldKey<E extends EntityKey> = E extends keyof MessageFields ? MessageFields[E] : never;

export const REQUIRED_MESSAGES: { [E in EntityKey]?: Partial<Record<MessageFieldKey<E>, string>> } = {
  // <custom:messages>
  lehrkraefte: { vorname: "Bitte den Vornamen eingeben.", nachname: "Bitte den Nachnamen eingeben.", instrumente: "Bitte mindestens ein Instrument auswählen." },
  probestundenzeiten: { lehrkraft: "Bitte eine Lehrkraft auswählen.", wochentag: "Bitte den Wochentag wählen.", startzeit: "Bitte die Startzeit eingeben." },
  sperrzeitraeume: { bezeichnung: "Bitte eine Bezeichnung eingeben.", startdatum: "Bitte das Startdatum wählen.", enddatum: "Bitte das Enddatum wählen." },
  probestunden_buchungen: { instrument: "Bitte ein Instrument wählen.", lehrkraft: "Bitte eine Lehrkraft auswählen.", probestundenzeit: "Bitte einen freien Termin wählen.", termin: "Bitte den Termin der Probestunde wählen.", schueler_vorname: "Bitte den Vornamen des Schülers eingeben.", schueler_nachname: "Bitte den Nachnamen des Schülers eingeben.", geburtsdatum: "Bitte das Geburtsdatum wählen.", vorkenntnisse: "Bitte die Vorkenntnisse auswählen.", email: "Bitte eine E-Mail-Adresse eingeben.", telefon: "Bitte eine Telefonnummer eingeben." },
  // </custom:messages>
};

/** The sentence shown when `key` of `entity` is required and empty — the
 *  agent's own text (translated at runtime like every page string), else the
 *  label sentence. Call it while rendering, not at module scope. */
export function requiredMessage(entity: EntityKey, key: string): string {
  const own = (REQUIRED_MESSAGES as Record<string, Record<string, string | undefined> | undefined>)[entity]?.[key];
  if (own && own.trim()) return tx(own);
  return t('v_required', { label: labelOf(entity, key) });
}

/** True when the agent wrote a sentence for the field. */
export function hasOwnMessage(entity: EntityKey, key: string): boolean {
  const own = (REQUIRED_MESSAGES as Record<string, Record<string, string | undefined> | undefined>)[entity]?.[key];
  return Boolean(own && own.trim());
}
