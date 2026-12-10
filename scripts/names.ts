/**
 * Other names the sources list people under. Wikidata, the base, takes up a new name as soon as someone changes
 * it, while Launch Library 2 and Supercluster can keep the one they flew under for years. The names differ, so
 * do the Wikipedia links and birth dates the sources give, and no matching rule pairs the records: enrich-ll2
 * would add LL2's as a second person. So both enrichers try these names too, after the person's own. Keyed by
 * id, as in astronauts.json: the Wikidata QID. enrich-ll2's report flags anyone who looks like a missing entry.
 */
import type { Person } from '../src/lib/types';

const OTHER_NAMES: Record<string, string[]> = {
	Q109952150: ['Nichole Ayers'] // Nichole Stilwell, who flew Crew-10 as Nichole Ayers
};

/** Every name a person goes by in the sources: their own, then any other listed above. */
export const namesOf = (p: Person): string[] => [p.name, ...(OTHER_NAMES[p.id] ?? [])];
