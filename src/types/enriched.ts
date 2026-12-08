import type { ProbestundenBuchungen, Probestundenzeiten } from './app';

export type EnrichedProbestundenzeiten = Probestundenzeiten & {
  lehrkraftName: string;
};

export type EnrichedProbestundenBuchungen = ProbestundenBuchungen & {
  lehrkraftName: string;
  probestundenzeitName: string;
};
