// What the station pages work out from the datasets: the Stays aboard each Station and each Expedition's crew
// (Stays live on people's Flights, docs/adr/0002, so both scan the people dataset once), the order of a Station's
// people, and where its Expeditions overlap.
import type { Expedition, Flight, Person, Stay } from './types';

export interface StayRow {
	person: Person;
	flight: Flight;
	stay: Stay;
}

/** `station/slug` — Expedition slugs are unique only within their Station (EO-1 is Salyut 6's, 7's and Mir's). */
export const expeditionKey = (station: string, slug: string) => `${station}/${slug}`;

/** A Stay in no Expedition is a Visitor's. */
export const isVisitor = (stay: Stay) => stay.expeditions.length === 0;

/** Every Stay aboard each Station, in arrival order. */
export function staysByStation(people: Person[]): Map<string, StayRow[]> {
	const out = new Map<string, StayRow[]>();
	for (const person of people)
		for (const flight of person.flights)
			for (const stay of flight.stays ?? []) {
				const rows = out.get(stay.station) ?? [];
				rows.push({ person, flight, stay });
				out.set(stay.station, rows);
			}
	for (const rows of out.values()) rows.sort((a, b) => a.stay.arrive.localeCompare(b.stay.arrive) || a.person.name.localeCompare(b.person.name));
	return out;
}

/** A Person's row in the station view: them, and the Stays to draw. */
export interface PersonRow {
	person: Person;
	stays: StayRow[];
}

export type RowSortKey = 'firstArrival' | 'lastArrival' | 'name' | 'timeAboard' | 'stays';

export const ROW_SORT_OPTIONS: { id: RowSortKey; label: string }[] = [
	{ id: 'firstArrival', label: 'First arrival' },
	{ id: 'lastArrival', label: 'Last arrival' },
	{ id: 'name', label: 'Name' },
	{ id: 'timeAboard', label: 'Time aboard' },
	{ id: 'stays', label: 'Number of Stays' }
];

const byName = (a: PersonRow, b: PersonRow) => a.person.name.localeCompare(b.person.name);
const lastArrival = (row: PersonRow) => row.stays.at(-1)!.stay.arrive;
const timeAboard = (row: PersonRow) => row.stays.reduce((ms, { stay }) => ms + endMs(stay.depart) - Date.parse(stay.arrive), 0);

// The sort is stable, so rows that tie keep the order they come in: first arrival, then name.
const ROW_SORTERS: Record<RowSortKey, (a: PersonRow, b: PersonRow) => number> = {
	firstArrival: () => 0,
	lastArrival: (a, b) => lastArrival(a).localeCompare(lastArrival(b)) || byName(a, b),
	name: byName,
	timeAboard: (a, b) => timeAboard(b) - timeAboard(a),
	stays: (a, b) => b.stays.length - a.stays.length
};

/** One row per Person of the Stays given (in arrival order, as staysByStation gives them). Only those Stays
 *  count towards the order, so it always matches the bars. */
export function personRows(stays: StayRow[], sort: RowSortKey = 'firstArrival'): PersonRow[] {
	const rows = new Map<string, PersonRow>();
	for (const r of stays) {
		const row = rows.get(r.person.slug) ?? { person: r.person, stays: [] };
		row.stays.push(r);
		rows.set(r.person.slug, row);
	}
	return [...rows.values()].sort(ROW_SORTERS[sort]);
}

/** Each Expedition's crew, keyed by expeditionKey: a row per person, in arrival order — once, though two of
 *  their Stays may name it (both of Kizim's Mir Stays on Soyuz T-15 are EO-1's). */
export function crewByExpedition(byStation: Map<string, StayRow[]>): Map<string, StayRow[]> {
	const out = new Map<string, StayRow[]>();
	for (const [station, rows] of byStation)
		for (const row of rows)
			for (const slug of row.stay.expeditions) {
				const key = expeditionKey(station, slug);
				const crew = out.get(key) ?? [];
				if (!crew.some((r) => r.person === row.person)) crew.push(row);
				out.set(key, crew);
			}
	return out;
}

/** Two Expeditions of one Station whose dates overlap, and the dates they share. */
export interface Overlap {
	earlier: Expedition;
	later: Expedition;
	start: string;
	/** Null while both are still under way. */
	end: string | null;
}

/** Every Overlap among the Expeditions given, which come in order of start within each Station. A same-day
 *  handover isn't one. */
export function overlaps(expeditions: Expedition[]): Overlap[] {
	const out: Overlap[] = [];
	expeditions.forEach((later, i) => {
		for (const earlier of expeditions.slice(0, i)) {
			if (earlier.station !== later.station) continue;
			const end = [earlier.end, later.end].filter((e) => e !== null).sort()[0] ?? null; // whichever ends first
			if (end === null || later.start < end) out.push({ earlier, later, start: later.start, end });
		}
	});
	return out;
}

/** A date's milliseconds, with an open end (ongoing) running to now. */
export const endMs = (iso: string | null) => (iso ? Date.parse(iso) : Date.now());
