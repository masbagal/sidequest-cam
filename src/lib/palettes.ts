export type PaletteId = 'paper-gold' | 'dmg-sage' | 'dusk-berry';
export type ThemeMode = 'light' | 'dark';

export type RgbTuple = readonly [number, number, number];

export interface ThemeTokens {
	bg1: string; // primary panel/surface background
	bg0: string; // secondary surface
	bg2: string; // mantle / deepest step
	text: string; // primary ink/text
	accent: string; // primary highlight (gold/moss/coral)
	divider: string; // inner border / slate divider
	error: string;
}

export interface Palette {
	id: PaletteId;
	name: string;
	shortName: string;
	/** Always ordered lightest (0) -> darkest (3) so Bayer dither photos never invert in dark mode. */
	stops: readonly [string, string, string, string];
	rgbStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple];
	modes: Record<ThemeMode, ThemeTokens>;
	/** Subtle tint overlay used for Cutscene & Field HUD lo-fi handheld grade. */
	photoGrade: {
		tintHex: string;
		tintAlpha: number;
		contrast: number;
		saturation: number;
	};
}

function hexToRgb(hex: string): RgbTuple {
	const clean = hex.replace('#', '');
	return [
		parseInt(clean.slice(0, 2), 16),
		parseInt(clean.slice(2, 4), 16),
		parseInt(clean.slice(4, 6), 16)
	] as const;
}

function buildPalette(
	id: PaletteId,
	name: string,
	shortName: string,
	light: ThemeTokens,
	dark: ThemeTokens,
	photoGrade: Palette['photoGrade']
): Palette {
	// Bayer stops always run bright -> dark using the light-mode paper, accent, slate, ink
	const stops = [light.bg1, light.accent, light.divider, light.text] as const;
	const rgbStops = [
		hexToRgb(stops[0]),
		hexToRgb(stops[1]),
		hexToRgb(stops[2]),
		hexToRgb(stops[3])
	] as const;
	return {
		id,
		name,
		shortName,
		stops,
		rgbStops,
		modes: { light, dark },
		photoGrade
	};
}

export const PALETTES: readonly Palette[] = [
	// Palette #1: Exact JRPG Slate + Gold tokens from bayar-sendiri (Light + Dark)
	buildPalette(
		'paper-gold',
		'Paper & Gold',
		'GOLD',
		{
			bg1: '#eae6d8', // paper
			bg0: '#ded7c4', // surface
			bg2: '#d3cbb4', // mantle
			text: '#1a1d24', // ink
			accent: '#b8863f', // gold
			divider: '#4a5164', // slate
			error: '#a5432c' // dim red
		},
		{
			bg1: '#1a1d24', // ink
			bg0: '#242833', // surface
			bg2: '#12141a', // mantle
			text: '#eae6d8', // paper
			accent: '#d1a05a', // brightened gold
			divider: '#4a5164', // same slate
			error: '#c65a3f' // brightened red
		},
		{
			tintHex: '#b8863f',
			tintAlpha: 0.08,
			contrast: 1.04,
			saturation: 0.86
		}
	),
	// Palette #2: Soft DMG Sage (Light + Dark)
	buildPalette(
		'dmg-sage',
		'Soft DMG Sage',
		'SAGE',
		{
			bg1: '#e4e8d5',
			bg0: '#d5dcc1',
			bg2: '#c4ceab',
			text: '#1b241d',
			accent: '#8ca072',
			divider: '#485c45',
			error: '#9c4a3a'
		},
		{
			bg1: '#1b241d',
			bg0: '#243026',
			bg2: '#121914',
			text: '#e4e8d5',
			accent: '#a5ba89',
			divider: '#485c45',
			error: '#c26351'
		},
		{
			tintHex: '#8ca072',
			tintAlpha: 0.1,
			contrast: 1.05,
			saturation: 0.78
		}
	),
	// Palette #3: Warm Dusk Berry (Light + Dark)
	buildPalette(
		'dusk-berry',
		'Warm Dusk Berry',
		'DUSK',
		{
			bg1: '#efe5dc',
			bg0: '#e3d3c6',
			bg2: '#d5c1b2',
			text: '#1f1924',
			accent: '#c97b63',
			divider: '#5d4a66',
			error: '#a93f3b'
		},
		{
			bg1: '#1f1924',
			bg0: '#2a2231',
			bg2: '#151119',
			text: '#efe5dc',
			accent: '#de9179',
			divider: '#5d4a66',
			error: '#cc5954'
		},
		{
			tintHex: '#c97b63',
			tintAlpha: 0.09,
			contrast: 1.04,
			saturation: 0.88
		}
	)
];

export const DEFAULT_PALETTE_ID: PaletteId = 'paper-gold';

export function getPalette(id: PaletteId): Palette {
	return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export function getThemeTokens(palette: Palette, mode: ThemeMode): ThemeTokens {
	return palette.modes[mode];
}
