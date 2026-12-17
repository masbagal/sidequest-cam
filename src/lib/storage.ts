import { DEFAULT_PALETTE_ID, type PaletteId, type ThemeMode } from './palettes';

const SHOT_COUNT_KEY = 'sidequest-cam:shot-count';
const PALETTE_KEY = 'sidequest-cam:palette';
const THEME_MODE_KEY = 'sidequest-cam:theme-mode';

const VALID_PALETTES: readonly PaletteId[] = ['paper-gold', 'dmg-sage', 'dusk-berry'];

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
		const raw = window.localStorage.getItem(PALETTE_KEY) as PaletteId | null;
		if (raw && VALID_PALETTES.includes(raw)) return raw;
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

export function readStoredThemeMode(): ThemeMode {
	try {
		const raw = window.localStorage.getItem(THEME_MODE_KEY);
		if (raw === 'light' || raw === 'dark') return raw;
	} catch {
		// Ignore storage errors
	}
	if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
		return 'dark';
	}
	return 'light';
}

export function saveStoredThemeMode(mode: ThemeMode): void {
	try {
		window.localStorage.setItem(THEME_MODE_KEY, mode);
	} catch {
		// Ignore storage errors
	}
}

export function formatShotCode(count: number): string {
	const safe = Math.max(1, Math.floor(count));
	return `IMG_${String(safe).padStart(4, '0')}`;
}

export function formatExportFilename(count: number): string {
	const safe = Math.max(1, Math.floor(count));
	return `sidequest-${String(safe).padStart(4, '0')}.png`;
}
