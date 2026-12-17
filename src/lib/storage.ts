import { DEFAULT_PALETTE_ID, PALETTES, type PaletteId } from './palettes';

export type FilterMode = 'dither' | 'scanline';

const SHOT_COUNT_KEY = 'sidequest-cam:shot-count';
const PALETTE_KEY = 'sidequest-cam:gb-palette';
const FILTER_MODE_KEY = 'sidequest-cam:filter-mode';

const VALID_PALETTES = new Set<string>(PALETTES.map((p) => p.id));

export function readShotCount(): number {
	try {
		const raw = window.localStorage.getItem(SHOT_COUNT_KEY);
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
	} catch {
		return 0;
	}
}

export function incrementShotCount(): number {
	const next = readShotCount() + 1;
	try {
		window.localStorage.setItem(SHOT_COUNT_KEY, String(next));
	} catch {
		// Ignore storage quota or private-mode errors
	}
	return next;
}

export function readStoredPalette(): PaletteId {
	try {
		const raw = window.localStorage.getItem(PALETTE_KEY);
		if (raw && VALID_PALETTES.has(raw)) return raw as PaletteId;
	} catch {
		// Ignore storage errors
	}
	return DEFAULT_PALETTE_ID;
}

export function saveStoredPalette(paletteId: PaletteId): void {
	try {
		window.localStorage.setItem(PALETTE_KEY, paletteId);
	} catch {
		// Ignore storage errors
	}
}

export function readStoredFilterMode(): FilterMode {
	try {
		const raw = window.localStorage.getItem(FILTER_MODE_KEY);
		if (raw === 'dither' || raw === 'scanline') return raw;
	} catch {
		// Ignore storage errors
	}
	return 'scanline';
}

export function saveStoredFilterMode(mode: FilterMode): void {
	try {
		window.localStorage.setItem(FILTER_MODE_KEY, mode);
	} catch {
		// Ignore storage errors
	}
}

export function getRandomFilterMode(): FilterMode {
	return Math.random() < 0.5 ? 'scanline' : 'dither';
}

export function formatShotCode(count: number): string {
	const safe = Math.max(1, Math.floor(count));
	return `IMG_${String(safe).padStart(4, '0')}`;
}

export function formatExportFilename(count: number): string {
	const safe = Math.max(1, Math.floor(count));
	return `sidequest-${String(safe).padStart(4, '0')}.png`;
}
