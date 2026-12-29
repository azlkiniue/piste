/**
 * What the station pages work out from the committed data (src/lib/data/): the order of a Station's people, and
 * where Expeditions overlap.
 * Expected values are the missions' own dates and counts, not what the code returns — or, for what the data
 * doesn't have to hold today (an Overlap still under way), made-up Expeditions.
 */
import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import people from '../src/lib/data/astronauts.min.json';
import stationData from '../src/lib/data/stations.min.json';
import { isVisitor, overlaps, personRows, staysByStation } from '../src/lib/station-index';
import { daysBetween, formatDateRange } from '../src/lib/time-scale';
import type { Person, StationData } from '../src/lib/types';

const byStation = staysByStation(people as Person[]);
const staysAboard = (station: string) => byStation.get(station)!;
const names = (rows: { person: Person }[]) => rows.map((r) => r.person.name);

describe("a Station's people, one row each", () => {
	test('in order of first arrival, unless asked otherwise', () => {
		// Skylab's three crews, each by name.
		expect(names(personRows(staysAboard('skylab')))).toEqual([
			'Joseph P. Kerwin',
			'Paul J. Weitz',
			'Pete Conrad',
			'Alan Bean',
			'Jack R. Lousma',
			'Owen K. Garriott',
			'Edward G. Gibson',
			'Gerald Carr',
			'William R. Pogue'
		]);
	});

	test('by name', () => {
		expect(names(personRows(staysAboard('skylab'), 'name'))).toEqual([
			'Alan Bean',
			'Edward G. Gibson',
			'Gerald Carr',
			'Jack R. Lousma',
			'Joseph P. Kerwin',
			'Owen K. Garriott',
			'Paul J. Weitz',
			'Pete Conrad',
			'William R. Pogue'
		]);
	});

	test('by time aboard, longest first: Kononenko on the ISS, Avdeyev on Mir', () => {
		expect(names(personRows(staysAboard('iss'), 'timeAboard'))[0]).toBe('Oleg Kononenko');
		expect(names(personRows(staysAboard('mir'), 'timeAboard'))[0]).toBe('Sergey Avdeyev');
	});

	test('by number of Stays, most first: Solovyev is the only person with five on Mir', () => {
		const rows = personRows(staysAboard('mir'), 'stays');
		expect(names(rows)[0]).toBe('Anatoly Yakovlevich Solovyev');
		expect(rows.slice(0, 2).map((r) => r.stays.length)).toEqual([5, 4]);
	});

	test("by last arrival, newest last: Mir's final crew come after everyone, Kaleri for his third Stay", () => {
		expect(names(personRows(staysAboard('mir'), 'lastArrival')).slice(-2)).toEqual(['Aleksandr Kaleri', 'Sergei Zalyotin']);
	});

	test('only the Stays shown count: Scott Kelly outlasts Simonyi, but not as Visitors', () => {
		// Kelly's year aboard was as Expedition crew; as a Visitor he had STS-118's 9 days to Simonyi's 23 over two Stays.
		const order = (stays: ReturnType<typeof staysAboard>) =>
			names(personRows(stays, 'timeAboard')).filter((n) => n === 'Scott Kelly' || n === 'Charles Simonyi');
		expect(order(staysAboard('iss'))).toEqual(['Scott Kelly', 'Charles Simonyi']);
		expect(order(staysAboard('iss').filter((r) => isVisitor(r.stay)))).toEqual(['Charles Simonyi', 'Scott Kelly']);
	});
});

describe('Overlaps', () => {
	afterEach(() => {
		setSystemTime(); // back to the real time
	});

	const { expeditions } = stationData as StationData;
	const on = (station: string) => overlaps(expeditions.filter((x) => x.station === station)).map((o) => [o.earlier.name, o.later.name, o.start, o.end]);

	test("Mir's longest: EO-16 and EO-17 shared 3 October to 4 November 1994", () => {
		expect(on('mir')).toContainEqual(['EO-16', 'EO-17', '1994-10-03', '1994-11-04']);
		expect(daysBetween('1994-10-03', '1994-11-04')).toBe(32);
	});

	test('a same-day handover is not one: none on the ISS from Expedition 20 on, though 18 and 19 shared 11 days', () => {
		const iss = on('iss');
		expect(iss).toHaveLength(18);
		expect(iss.at(-1)).toEqual(['Expedition 18', 'Expedition 19', '2009-03-28', '2009-04-08']);
		expect(iss.filter(([earlier]) => earlier === 'Expedition 50')).toEqual([]); // Pesquet's Stay covers 50 and 51
	});

	test('only within a Station: Soyuz T-15 made Mir EO-1 and Salyut 7 EO-5 run at once', () => {
		const t15 = expeditions.filter((x) => (x.station === 'mir' && x.slug === 'eo-1') || (x.station === 'salyut-7' && x.slug === 'eo-5'));
		expect(t15).toHaveLength(2);
		expect(overlaps(t15)).toEqual([]);
	});

	test('open-ended while both are under way, and ends with whichever ends first', () => {
		const year = { slug: 'a', station: 'tiangong', name: 'A', start: '2026-05-24', end: null, ongoing: true };
		const next = { slug: 'b', station: 'tiangong', name: 'B', start: '2026-11-25', end: null, ongoing: true };
		expect(overlaps([year, next])).toMatchObject([{ start: '2026-11-25', end: null }]);
		expect(overlaps([year, { ...next, end: '2027-03-01', ongoing: false }])).toMatchObject([{ start: '2026-11-25', end: '2027-03-01' }]);
	});

	test('dates read as a range, with the year once when both ends share it', () => {
		expect(formatDateRange('1994-10-03', '1994-11-04')).toBe('3 Oct – 4 Nov 1994');
		expect(formatDateRange('1988-11-26', '1989-01-05')).toBe('26 Nov 1988 – 5 Jan 1989');
		expect(formatDateRange('2026-11-25', null)).toBe('25 Nov 2026 – now');
	});

	test('days so far are whole days, whatever the time of day', () => {
		setSystemTime(new Date('2026-12-29T23:00:00Z'));
		expect(daysBetween('2026-11-25', null)).toBe(34);
	});
});
