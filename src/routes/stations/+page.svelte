<script lang="ts">
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import StationLanes from '#lib/components/StationLanes.svelte';
	import Legend from '#lib/components/Legend.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import astronautsData from '#lib/data/astronauts.min.json';
	import stationData from '#lib/data/stations.min.json';
	import type { Person, StationData } from '#lib/types.ts';
	import { COLOR_BY_OPTIONS } from '#lib/colors.ts';
	import { colorChoice, personColor, setColorChoice, type ColorChoice } from '#lib/color-choice.svelte.ts';
	import { crewByExpedition, staysByStation } from '#lib/station-index.ts';

	const people = astronautsData as Person[];
	const { stations, expeditions } = stationData as StationData;
	const byStation = staysByStation(people);
	const crew = crewByExpedition(byStation);
	// Everyone in an Expedition, once — the Legend counts them.
	const crewPeople = [...new Set([...crew.values()].flat().map((r) => r.person))];
	const aboardNow = [...byStation.values()].flat().filter((r) => r.stay.ongoing).length;

	// The Stations opened out live in the URL (?expand=mir,iss), so they survive Back, a reload and sharing. Read only
	// in the browser: the page is prerendered, and a prerendered page has no query string. A real navigation rather than
	// a shallow one, which page.url — and so Back — wouldn't follow.
	const asked = $derived((browser && page.url.searchParams.get('expand')?.split(',')) || []);
	const open = $derived(new Set(asked.filter((slug) => stations.some((life) => life.slug === slug))));
	function setOpen(next: Set<string>) {
		const slugs = stations.map((life) => life.slug).filter((slug) => next.has(slug));
		goto(resolve(slugs.length ? `/stations?expand=${slugs.join(',')}` : '/stations'), { replace: true, reset: false });
	}

	let highlight = $state<string | null>(null);
	$effect(() => {
		colorChoice.by; // a new colour dimension has new values: drop the pick
		highlight = null;
	});
</script>

<svelte:head>
	<title>Space stations — Piste</title>
</svelte:head>

<div class="flex h-screen flex-col overflow-hidden">
	<header class="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
		<div class="mr-auto">
			<h1 class="text-base font-bold leading-tight tracking-tight">
				Piste <span class="font-normal text-zinc-400">· Space stations</span>
			</h1>
			<p class="text-[11px] text-zinc-500 dark:text-zinc-400">
				{stations.length} stations · {expeditions.length} expeditions ·
				<span class="text-emerald-600 dark:text-emerald-400">{aboardNow} aboard now</span>
			</p>
		</div>

		<label class="flex items-center gap-1.5 text-xs text-zinc-500">
			Colour
			<select
				value={colorChoice.by}
				onchange={(e) => setColorChoice(e.currentTarget.value as ColorChoice)}
				class="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-zinc-700 focus:outline-none dark:border-zinc-700 dark:text-zinc-200"
			>
				<option value="expedition">Expedition</option>
				{#each COLOR_BY_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
			</select>
		</label>

		<nav class="flex items-center gap-3 text-xs text-zinc-500">
			<a href={resolve('/')} class="underline-offset-2 hover:text-zinc-800 hover:underline dark:hover:text-zinc-200">People</a>
			<a href={resolve('/about')} class="hidden underline-offset-2 hover:text-zinc-800 hover:underline sm:inline dark:hover:text-zinc-200">About</a>
		</nav>
		<ThemeToggle />
	</header>

	<main class="flex min-h-0 flex-1 flex-col">
		<div class="min-h-0 flex-1">
			<StationLanes
				{stations}
				{expeditions}
				{crew}
				colorBy={colorChoice.by}
				{highlight}
				{open}
				onopen={setOpen}
				stationHref={(slug) => resolve(`stations/${slug}`)}
				expeditionHref={(exp) => resolve(`stations/${exp.station}?expedition=${exp.slug}`)}
			/>
		</div>
		{#if colorChoice.by !== 'expedition'}
			<div class="border-t border-zinc-200 px-4 py-2 dark:border-zinc-800">
				<Legend people={crewPeople} by={personColor(colorChoice.by)} bind:highlight />
			</div>
		{/if}
	</main>
</div>
