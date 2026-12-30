<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { STATIONS } from '#lib/stations.ts';
	import type { Expedition, StationLife } from '#lib/types.ts';
	import { makeScale, ticksInView, fitSpan, daysBetween, formatDate, formatDateRange, formatDuration, DAY, MAX_PX_PER_YEAR, YEAR } from '#lib/time-scale.ts';
	import { colorFor, valueOf } from '#lib/colors.ts';
	import { personColor, type ColorChoice } from '#lib/color-choice.svelte.ts';
	import { endMs, expeditionKey, overlaps, type Overlap, type StayRow } from '#lib/station-index.ts';
	import Flags from './Flags.svelte';

	interface Props {
		/** The Stations' lifetimes, in launch order: one lane each. */
		stations: StationLife[];
		expeditions: Expedition[];
		/** Each Expedition's crew, keyed by expeditionKey. */
		crew: Map<string, StayRow[]>;
		/** "expedition" draws each Expedition in neutral shades; a person dimension stripes it, one stripe per crew member. */
		colorBy: ColorChoice;
		/** A value of that dimension to pick out: Expeditions with no one of it fade. */
		highlight?: string | null;
		/** The Stations opened out: a lane per Expedition beneath their own. */
		open: Set<string>;
		onopen: (open: Set<string>) => void;
		/** Where a lane's label, and each Expedition, lead — the station view. */
		stationHref: (slug: string) => string;
		expeditionHref: (exp: Expedition) => string;
	}
	let { stations, expeditions, crew, colorBy, highlight = null, open, onopen, stationHref, expeditionHref }: Props = $props();

	const LABEL_W = 164;
	const LANE_H = 44;
	const EXP_LANE_H = 22;
	const HEADER_H = 30;
	const BAR_H = 18;
	const EXP_BAR_H = 12;

	let viewportW = $state(1000);
	let scrollLeft = $state(0);
	let zoom = $state(0); // px-per-year; 0 means "fit"

	const minMs = Date.UTC(1971, 0, 1);
	const maxMs = Date.now() + 150 * DAY;
	const totalYears = (maxMs - minMs) / YEAR;

	const avail = $derived(Math.max(3 * totalYears, viewportW - LABEL_W - 14));
	const fitPxPerYear = $derived(avail / totalYears);
	const pxPerYear = $derived(zoom || fitPxPerYear);
	const plotW = $derived(totalYears * pxPerYear);
	const scale = $derived(makeScale(minMs, maxMs, plotW));
	const ticks = $derived(ticksInView(scale, scrollLeft, avail, pxPerYear));
	const nowX = $derived(scale.x(Date.now()));

	const byStation = $derived.by(() => {
		const m = new Map<string, Expedition[]>();
		for (const exp of expeditions) m.set(exp.station, [...(m.get(exp.station) ?? []), exp]);
		return m;
	});
	const overlapsByStation = $derived(new Map([...byStation].map(([slug, exps]) => [slug, overlaps(exps)])));
	const stripes = $derived(colorBy === 'expedition' ? null : personColor(colorBy));

	function span(start: string, end: string | null, min = 2) {
		const x = scale.x(Date.parse(start));
		return { x, w: Math.max(min, scale.x(endMs(end)) - x) };
	}
	const years = (l: StationLife) =>
		`${l.launched.slice(0, 4)}–${l.deorbited ? (l.deorbited.slice(0, 2) === l.launched.slice(0, 2) ? l.deorbited.slice(2, 4) : l.deorbited.slice(0, 4)) : 'now'}`;

	// As far out as it goes is "fit" (0), which follows the window's width.
	const zoomFor = (px: number) => (px <= fitPxPerYear ? 0 : Math.min(MAX_PX_PER_YEAR, px));

	// zoom around the horizontal centre of the viewport
	let scrollEl = $state<HTMLDivElement>();
	async function setZoom(next: number) {
		const centerMs = scrollEl ? scale.invertX(scrollEl.scrollLeft + (scrollEl.clientWidth - LABEL_W) / 2) : minMs;
		zoom = zoomFor(next);
		await tick(); // the plot at its new width, then scroll
		if (scrollEl) scrollEl.scrollLeft = scale.x(centerMs) - (scrollEl.clientWidth - LABEL_W) / 2;
	}

	// Opening a Station zooms to the crewed years of every open one, so they can be compared; closing one leaves
	// the view alone.
	let wasOpen = new Set<string>();
	$effect(() => {
		const opened = [...open].some((slug) => !wasOpen.has(slug));
		wasOpen = open;
		if (opened) untrack(showOpen);
	});
	async function showOpen() {
		if (!scrollEl) return;
		viewportW = scrollEl.clientWidth; // the new lanes may just have brought in a scrollbar
		const exps = [...open].flatMap((slug) => byStation.get(slug) ?? []);
		const fit = fitSpan(Math.min(...exps.map((exp) => Date.parse(exp.start))), Math.max(...exps.map((exp) => endMs(exp.end))), avail);
		zoom = zoomFor(fit.pxPerYear);
		await tick();
		scrollEl.scrollLeft = scale.x(fit.from);
	}
	function toggle(slug: string) {
		const next = new Set(open);
		if (!next.delete(slug)) next.add(slug);
		onopen(next);
	}
	const allOpen = $derived(open.size === stations.length);

	// raw: replaced whole, and its Overlaps are matched to the Expedition by identity, which a deep proxy breaks
	let hover = $state.raw<{ exp: Expedition; rows: StayRow[]; overlaps: Overlap[]; cx: number; cy: number } | null>(null);
</script>

<!-- An Expedition's bar: on its Station's lane, and on its own when the Station is opened out. -->
{#snippet bar(exp: Expedition, i: number, top: number, height: number)}
	{const g = $derived(span(exp.start, exp.end))}
	{const rows = $derived(crew.get(expeditionKey(exp.station, exp.slug)) ?? [])}
	{const itsOverlaps = $derived((overlapsByStation.get(exp.station) ?? []).filter((o) => o.earlier === exp || o.later === exp))}
	{const values = $derived(stripes ? rows.map((r) => valueOf(r.person, stripes)) : [])}
	{const faded = $derived(!!stripes && !!highlight && !values.includes(highlight))}
	<!-- a faded bar doesn't pulse: the pulse animates opacity, and would undo the fading -->
	<a
		href={expeditionHref(exp)}
		class="absolute flex flex-col overflow-hidden rounded-[2px] ring-1 ring-zinc-50 transition-opacity dark:ring-zinc-950 {exp.ongoing && !faded
			? 'piste-pulse'
			: ''} {stripes ? '' : i % 2 ? 'bg-zinc-500 dark:bg-zinc-400' : 'bg-zinc-400 dark:bg-zinc-500'} {faded ? 'opacity-25' : ''}"
		style="left:{g.x}px; width:{g.w}px; top:{top}px; height:{height}px"
		onmouseenter={(e: MouseEvent) => (hover = { exp, rows, overlaps: itsOverlaps, cx: e.clientX, cy: e.clientY })}
		onmousemove={(e: MouseEvent) => (hover = { exp, rows, overlaps: itsOverlaps, cx: e.clientX, cy: e.clientY })}
		onmouseleave={() => (hover = null)}
		aria-label="{exp.name}, {STATIONS[exp.station].short}"
	>
		{#each values as v, j (j)}
			<div class="min-h-0 flex-1" style="background:{colorFor(stripes!, v)}"></div>
		{/each}
	</a>
{/snippet}

<div class="flex h-full flex-col">
	<!-- toolbar -->
	<div
		class="flex items-center justify-between gap-3 border-b border-zinc-200 px-3 py-1.5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400"
	>
		<span class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
			<span>Each bar is an Expedition — a Station's resident crew{stripes ? ', one stripe per crew member' : ''}</span>
			{#if open.size}
				<span class="flex items-center gap-1.5"><span class="h-[11px] w-1.5 bg-amber-500/60"></span>Overlap</span>
			{/if}
		</span>
		<div class="flex shrink-0 items-center gap-1">
			<button
				class="mr-1 rounded border border-zinc-300 px-2 py-0.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
				onclick={() => onopen(new Set(allOpen ? [] : stations.map((life) => life.slug)))}>{allOpen ? 'Collapse all' : 'Expand all'}</button
			>
			<button
				class="grid h-6 w-6 place-items-center rounded border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
				onclick={() => setZoom((zoom || fitPxPerYear) / 1.6)}
				disabled={pxPerYear <= fitPxPerYear + 0.01}
				aria-label="Zoom out">−</button
			>
			<button
				class="rounded border border-zinc-300 px-2 py-0.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
				onclick={() => (zoom = 0)}>Fit</button
			>
			<button
				class="grid h-6 w-6 place-items-center rounded border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
				onclick={() => setZoom((zoom || fitPxPerYear) * 1.6)}
				disabled={pxPerYear >= MAX_PX_PER_YEAR}
				aria-label="Zoom in">+</button
			>
		</div>
	</div>

	<div
		bind:this={scrollEl}
		bind:clientWidth={viewportW}
		onscroll={(e) => (scrollLeft = e.currentTarget.scrollLeft)}
		class="scrollbar-thin relative flex-1 overflow-auto"
	>
		<div class="relative" style="width:{LABEL_W + plotW}px">
			<!-- gridlines + now line -->
			<div class="pointer-events-none absolute top-0" style="left:{LABEL_W}px; width:{plotW}px; height:100%">
				{#each ticks as t (t.ms)}
					<div
						class="absolute top-0 h-full border-l {t.major
							? 'border-zinc-300/70 dark:border-zinc-700/70'
							: 'border-zinc-200/60 dark:border-zinc-800/50'}"
						style="left:{scale.x(t.ms)}px"
					></div>
				{/each}
				<div class="absolute top-0 h-full border-l-2 border-emerald-500/70" style="left:{nowX}px"></div>
			</div>

			<!-- axis -->
			<div class="sticky top-0 z-30 flex" style="height:{HEADER_H}px">
				<div
					class="sticky left-0 z-10 flex items-center bg-zinc-50 px-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:bg-zinc-950"
					style="width:{LABEL_W}px"
				>
					Station
				</div>
				<div class="relative flex-1 border-b border-zinc-200 bg-zinc-50/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
					{#each ticks as t (t.ms)}
						<div
							class="absolute top-1.5 -translate-x-1/2 text-[11px] tabular-nums {t.major
								? 'font-semibold text-zinc-600 dark:text-zinc-300'
								: 'text-zinc-400'}"
							style="left:{scale.x(t.ms)}px"
						>
							{t.label}
						</div>
					{/each}
					<div
						class="absolute top-1.5 -translate-x-1/2 rounded bg-emerald-500/15 px-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
						style="left:{nowX}px"
					>
						now
					</div>
				</div>
			</div>

			<!-- lanes -->
			{#each stations as life (life.slug)}
				{const station = $derived(STATIONS[life.slug])}
				{const track = $derived(span(life.launched, life.deorbited))}
				{const exps = $derived(byStation.get(life.slug) ?? [])}
				{const isOpen = $derived(open.has(life.slug))}
				<div class="flex" style="height:{LANE_H}px">
					<div
						class="sticky left-0 z-20 flex border-b border-zinc-100 bg-zinc-50 dark:border-zinc-900 dark:bg-zinc-950"
						style="width:{LABEL_W}px"
					>
						<button
							class="grid w-7 shrink-0 place-items-center text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
							onclick={() => toggle(life.slug)}
							aria-expanded={isOpen}
							aria-label="{station.short}: a lane for each Expedition"
							title={isOpen ? 'Collapse' : 'Expand: a lane for each Expedition'}
						>
							<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 {isOpen ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>
						</button>
						<a
							href={stationHref(life.slug)}
							class="flex min-w-0 flex-1 flex-col justify-center pl-1 pr-3 hover:bg-zinc-100 dark:hover:bg-zinc-900"
							title={station.name ? `${station.name} — ${station.note}` : station.note}
						>
							<span class="truncate text-[13px] font-medium text-zinc-700 dark:text-zinc-200">{station.short}</span>
							<span class="text-[11px] tabular-nums text-zinc-400">{years(life)}</span>
						</a>
					</div>
					<div class="relative flex-1 border-b border-zinc-100/70 dark:border-zinc-900/70">
						<div
							class="absolute rounded-[3px] bg-zinc-200/80 dark:bg-zinc-800/80"
							style="left:{track.x}px; width:{track.w}px; top:{(LANE_H - BAR_H) / 2 + 4}px; height:{BAR_H - 8}px"
							title="{station.short} in orbit, {formatDate(life.launched)} – {life.deorbited ? formatDate(life.deorbited) : 'now'}"
						></div>
						{#each exps as exp, i (exp.slug)}
							{@render bar(exp, i, (LANE_H - BAR_H) / 2, BAR_H)}
						{/each}
					</div>
				</div>
				{#if isOpen}
					<div class="relative">
						{#each exps as exp, i (exp.slug)}
							<div class="flex" style="height:{EXP_LANE_H}px">
								<div
									class="sticky left-0 z-20 flex items-center justify-between gap-1 border-b border-zinc-100 bg-zinc-50 pl-8 pr-2 text-[11px] text-zinc-500 dark:border-zinc-900 dark:bg-zinc-950 dark:text-zinc-400"
									style="width:{LABEL_W}px"
								>
									<span class="truncate">{exp.name}</span>
									<span class="shrink-0 tabular-nums text-zinc-400">{daysBetween(exp.start, exp.end)} d</span>
								</div>
								<div class="relative flex-1 border-b border-zinc-100/70 dark:border-zinc-900/70">
									{@render bar(exp, i, (EXP_LANE_H - EXP_BAR_H) / 2, EXP_BAR_H)}
								</div>
							</div>
						{/each}
						<!-- Overlaps, across the lanes of the two Expeditions -->
						{#each overlapsByStation.get(life.slug) ?? [] as o (`${o.earlier.slug} ${o.later.slug}`)}
							{const g = $derived(span(o.start, o.end))}
							{const from = $derived(exps.indexOf(o.earlier))}
							{const to = $derived(exps.indexOf(o.later))}
							<div
								class="pointer-events-none absolute bg-amber-500/60"
								style="left:{LABEL_W + g.x}px; width:{g.w}px; top:{from * EXP_LANE_H + (EXP_LANE_H - EXP_BAR_H) / 2}px; height:{(to - from) * EXP_LANE_H + EXP_BAR_H}px"
							></div>
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	</div>
</div>

{#if hover}
	<div
		class="pointer-events-none fixed z-50 max-w-xs rounded-lg border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95"
		style="left:{Math.min(hover.cx + 14, viewportW - 240)}px; top:{hover.cy + 14}px"
	>
		<div class="font-semibold text-zinc-800 dark:text-zinc-100">{hover.exp.name}</div>
		<div class="text-zinc-500">{STATIONS[hover.exp.station].short}</div>
		<div class="mt-1 flex items-center gap-1.5 text-zinc-500">
			<span>{formatDate(hover.exp.start)}</span>
			<span>→</span>
			<span>{hover.exp.ongoing ? 'now' : formatDate(hover.exp.end)}</span>
			<span class="text-zinc-400">· {formatDuration(hover.exp.start, hover.exp.ongoing ? null : hover.exp.end)}</span>
		</div>
		{#each hover.overlaps as o (`${o.earlier.slug} ${o.later.slug}`)}
			{const days = $derived(daysBetween(o.start, o.end))}
			<div class="mt-0.5 text-amber-700 dark:text-amber-400">
				Overlaps {(o.earlier === hover.exp ? o.later : o.earlier).name}: {formatDateRange(o.start, o.end)} ({days}
				{days === 1 ? 'day' : 'days'}{o.end ? '' : ' so far'})
			</div>
		{/each}
		<ul class="mt-1.5 space-y-0.5">
			{#each hover.rows as r (r.person.slug)}
				<li class="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
					<Flags countries={r.person.nationalities} reserve={2} />
					<span class="truncate">{r.person.name}</span>
				</li>
			{/each}
		</ul>
	</div>
{/if}
