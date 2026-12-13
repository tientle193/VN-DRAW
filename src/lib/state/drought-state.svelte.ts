import { resolve } from '$app/paths';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
	availableYears,
	continuousDomain as computeContinuousDomain,
	ALL_YEARS,
	type DriFeatureCollection,
	type Domain,
	type IndicatorId
} from '$lib/dri';

export type Basemap = 'satellite' | 'street';

// SPEI Types
export type LayerCategory = 'drought' | 'spei';
export type SpeiSubtype = 'gwr' | 'lisa';
export const VALID_SPEI_YEARS = [2015, 2020, 2026] as const;
/** LISA clusters only exist for these years; 2026 is raster-only. */
export const LISA_SPEI_YEARS = [2015, 2020] as const;
/** Months available per SPEI year (default: all 12). */
const SPEI_MONTHS_BY_YEAR: Record<number, number> = { 2026: 8 };

function speiYearsFor(sub: SpeiSubtype): readonly number[] {
	return sub === 'lisa' ? LISA_SPEI_YEARS : VALID_SPEI_YEARS;
}

function cacheKey(indicator: IndicatorId, year: number): string {
	return `${indicator}:${year}`;
}

function apiPathFor(indicator: IndicatorId, year: number): string {
	switch (indicator) {
		case 'dri':
			return resolve('/api/dri');
		case 'dei':
			return resolve('/api/dei');
		case 'dvi':
			return resolve('/api/dvi');
		case 'dhi':
			return resolve('/api/dhi/[year]', { year: String(year) });
	}
}

class DroughtState {
	private datasets = new SvelteMap<string, DriFeatureCollection>();
	private loadingKeys = new SvelteSet<string>();
	private errorsByKey = new SvelteMap<string, string>();

	// Mode / Category selection
	category = $state<LayerCategory>('drought');
	speiSubtype = $state<SpeiSubtype>('gwr');

	// Indicator & Time state
	selectedIndicator = $state<IndicatorId>('dri');
	selectedYear = $state(2020);
	selectedMonth = $state(1);
	selectedProvinceName = $state<string | null>(null);
	basemap = $state<Basemap>('satellite');

	// Vietnam boundary
	showNewBoundary = $state(false);
	boundary = $state.raw<DriFeatureCollection | null>(null);
	private boundaryLoading = false;

	// Derived states
	currentKey = $derived(cacheKey(this.selectedIndicator, this.selectedYear));
	currentData = $derived(this.datasets.get(this.currentKey) ?? null);
	loading = $derived(this.loadingKeys.has(this.currentKey));
	error = $derived(this.errorsByKey.get(this.currentKey) ?? null);
	
	dataFor(indicator: IndicatorId, year: number): DriFeatureCollection | null {
		return this.datasets.get(cacheKey(indicator, year)) ?? null;
	}


	years = $derived.by(() => {
		if (this.category === 'spei') return [...speiYearsFor(this.speiSubtype)];
		if (this.selectedIndicator === 'dhi') return ALL_YEARS;
		return this.currentData ? availableYears(this.currentData, this.selectedIndicator) : ALL_YEARS;
	});

	/** Months selectable for the current view (SPEI 2026 only runs Jan–Aug). */
	months = $derived.by(() => {
		const n = this.category === 'spei' ? (SPEI_MONTHS_BY_YEAR[this.selectedYear] ?? 12) : 12;
		return Array.from({ length: n }, (_, i) => i + 1);
	});

	continuousDomain: Domain | null = $derived(
		this.category === 'drought' && this.selectedIndicator !== 'dri' && this.currentData
			? computeContinuousDomain(this.currentData, this.selectedIndicator, this.selectedYear)
			: null
	);

	focusProvince: ((name: string) => void) | null = null;

	// Actions
	setCategory(cat: LayerCategory) {
		this.category = cat;
		if (cat === 'spei') {
			if (!speiYearsFor(this.speiSubtype).includes(this.selectedYear)) {
				this.selectedYear = 2015;
			}
			this.clampSpeiMonth();
		}
	}

	setSpeiSubtype(sub: SpeiSubtype) {
		this.speiSubtype = sub;
		this.setCategory('spei');
	}

	private clampSpeiMonth() {
		const max = SPEI_MONTHS_BY_YEAR[this.selectedYear] ?? 12;
		if (this.selectedMonth > max) this.selectedMonth = max;
	}

	setDroughtIndicator(indicator: IndicatorId) {
		this.setCategory('drought');
		this.selectedIndicator = indicator;
		this.ensureLoaded(indicator, this.selectedYear);
	}

	setYear(year: number) {
		if (this.category === 'spei' && !speiYearsFor(this.speiSubtype).includes(year)) {
			return;
		}
		this.selectedYear = year;
		if (this.category === 'spei') this.clampSpeiMonth();
		if (this.category === 'drought') {
			this.ensureLoaded(this.selectedIndicator, year);
		}
	}

	setMonth(month: number) {
		if (month >= 1 && month <= 12) {
			this.selectedMonth = month;
		}
	}

	async ensureLoaded(indicator: IndicatorId, year: number) {
		const key = cacheKey(indicator, year);
		if (this.datasets.has(key) || this.loadingKeys.has(key)) return;
		this.loadingKeys.add(key);
		try {
			const res = await fetch(apiPathFor(indicator, year), { cache: 'no-store' });
			if (!res.ok) throw new Error(`Failed to load ${indicator} data (${res.status})`);
			const fc = (await res.json()) as DriFeatureCollection;

			if (indicator !== 'dhi') {
				// Single multi-year files: populate cache for all years
				for (const y of ALL_YEARS) {
					this.datasets.set(cacheKey(indicator, y), fc);
				}
			} else {
				this.datasets.set(key, fc);
			}

			if (this.years.length && !this.years.includes(this.selectedYear)) {
				this.selectedYear = this.years.at(-1)!;
			}
		} catch (err) {
			this.errorsByKey.set(
				key,
				err instanceof Error ? err.message : `Unknown error loading ${indicator}`
			);
		} finally {
			this.loadingKeys.delete(key);
		}
	}

	async loadBoundary() {
		if (this.boundary || this.boundaryLoading) return;
		this.boundaryLoading = true;
		try {
			const res = await fetch(resolve('/api/boundary'));
			if (res.ok) this.boundary = (await res.json()) as DriFeatureCollection;
		} finally {
			this.boundaryLoading = false;
		}
	}
}

export const droughtState = new DroughtState();