export type PaletteId =
	| 'ice-cream'
	| 'coldfire'
	| 'coral-4'
	| 'honeygb'
	| 'purpledawn'
	| 'nostalgia'
	| 'kirokaze'
	| 'spacehaze'
	| 'demichrome'
	| 'hollow';

export type RgbTuple = readonly [number, number, number];

export interface GbPalette {
	id: PaletteId;
	name: string;
	shortName: string;
	author: string;
	/**
	 * Official 4 Lospec Game Boy stops ordered brightest -> darkest:
	 * [0] c0: lightest (paper / dialog fill / A button / reticles)
	 * [1] c1: light-mid (margin dots / frame shadow / warm midtone)
	 * [2] c2: dark-mid (deep midtone / dither transition)
	 * [3] c3: darkest (ink / borders / typography / A glyph)
	 */
	stops: readonly [string, string, string, string];
	rgbStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple];
}

function hexToRgb(hex: string): RgbTuple {
	const clean = hex.replace('#', '');
	return [
		parseInt(clean.slice(0, 2), 16),
		parseInt(clean.slice(2, 4), 16),
		parseInt(clean.slice(4, 6), 16)
	] as const;
}

function makePalette(
	id: PaletteId,
	name: string,
	shortName: string,
	author: string,
	stops: readonly [string, string, string, string]
): GbPalette {
	return {
		id,
		name,
		shortName,
		author,
		stops,
		rgbStops: [
			hexToRgb(stops[0]),
			hexToRgb(stops[1]),
			hexToRgb(stops[2]),
			hexToRgb(stops[3])
		] as const
	};
}

/**
 * Curated official Lospec 4-color Game Boy palettes (https://lospec.com/palette-list/tag/gameboy).
 * All ordered lightest -> darkest so both Bayer dithering and UI contrast stay crisp.
 */
export const PALETTES: readonly GbPalette[] = [
	makePalette('ice-cream', 'Ice Cream GB', 'ICE CREAM', 'Kerrie Lake', [
		'#fff6d3',
		'#f9a875',
		'#eb6b6f',
		'#7c3f58'
	]),
	makePalette('coldfire', 'Coldfire GB', 'COLDFIRE', 'Kerrie Lake', [
		'#f6c6a8',
		'#d17c7c',
		'#5b768d',
		'#46425e'
	]),
	makePalette('coral-4', 'Coral 4', 'CORAL 4', 'Yousurname', [
		'#ffd0a4',
		'#f4949c',
		'#7c9aac',
		'#68518a'
	]),
	makePalette('honeygb', 'HoneyGB', 'HONEY GB', 'AnubiArts', [
		'#e9f5da',
		'#f0b695',
		'#877286',
		'#3e3a42'
	]),
	makePalette('purpledawn', 'PurpleDawn', 'PURPLEDAWN', 'WildLeoKnight', [
		'#eefded',
		'#9a7bbc',
		'#2d757e',
		'#001b2e'
	]),
	makePalette('nostalgia', 'Nostalgia', 'NOSTALGIA', 'WildLeoKnight', [
		'#d0d058',
		'#a0a840',
		'#708028',
		'#405010'
	]),
	makePalette('kirokaze', 'Kirokaze GB', 'KIROKAZE', 'Kirokaze', [
		'#e2f3e4',
		'#94e344',
		'#46878f',
		'#332c50'
	]),
	makePalette('spacehaze', 'Spacehaze', 'SPACEHAZE', 'WildLeoKnight', [
		'#f8e3c4',
		'#cc3495',
		'#6b1fb1',
		'#0b0630'
	]),
	makePalette('demichrome', '2bit Demichrome', 'DEMICHROME', 'Space Sandwich', [
		'#e9efec',
		'#a0a08b',
		'#555568',
		'#211e20'
	]),
	makePalette('hollow', 'Hollow', 'HOLLOW', 'Poltergasm', [
		'#fafbf6',
		'#c6b7be',
		'#565a75',
		'#0f0f1b'
	])
];

export const DEFAULT_PALETTE_ID: PaletteId = 'ice-cream';

export function getPalette(id: PaletteId): GbPalette {
	return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export function getRandomPaletteId(): PaletteId {
	const index = Math.floor(Math.random() * PALETTES.length);
	return PALETTES[index]?.id ?? DEFAULT_PALETTE_ID;
}
