/**
 * What the station pages work out from the committed data (src/lib/data/): the order of a Station's people.
 * Expected values are the missions' own dates and counts, not what the code returns.
 */
import { describe, expect, test } from 'bun:test';
import people from '../src/lib/data/astronauts.min.json';
import { isVisitor, personRows, staysByStation } from '../src/lib/station-index';
import type { Person } from '../src/lib/types';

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
