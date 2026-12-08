// Auto-generated. Per-entity form-enhancements config for "Sperrzeiträume".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["bezeichnung", {"row": ["startdatum", "enddatum"]}],
  defaults: {
    'startdatum': { kind: 'today' },
    'enddatum': { kind: 'todayOffset', days: 7 },
  },
  computed: {
    '_sperrzeitraum_dauer_tage': { kind: 'dateDiff', from: 'startdatum', to: 'enddatum', unit: 'days' },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
