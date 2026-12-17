import { describe, expect, it } from 'vitest';
import { applyBayerDither4Color, applyScanlineMonoTone, shapePortraitLuminance } from './bayer';
import { computeCoverCrop, TARGET_ASPECT } from './crop';
import { isIosDevice } from './export';
import { DEFAULT_PALETTE_ID, getPalette, getRandomPaletteId, PALETTES } from './palettes';
import { createPhraseDeck, getPhrasesByVibe, getRandomPhrase, PHRASES } from './phrases';
import { formatExportFilename, formatShotCode, getRandomFilterMode } from './storage';
import { wrapText } from './text';
import { isNewerDeploy } from './updater';

describe('Lospec Game Boy palettes', () => {
	it('defines 10 curated 4-color Lospec GB palettes with valid RGB stops', () => {
		expect(PALETTES).toHaveLength(10);
		expect(DEFAULT_PALETTE_ID).toBe('ice-cream');
		for (const palette of PALETTES) {
			expect(palette.stops).toHaveLength(4);
			expect(palette.rgbStops).toHaveLength(4);
			for (const rgb of palette.rgbStops) {
				expect(rgb).toHaveLength(3);
				for (const channel of rgb) {
					expect(channel).toBeGreaterThanOrEqual(0);
					expect(channel).toBeLessThanOrEqual(255);
				}
			}
		}
	});

	it('includes exact official hex stops for requested Lospec GB palettes', () => {
		expect(getPalette('ice-cream').stops).toEqual(['#fff6d3', '#f9a875', '#eb6b6f', '#7c3f58']);
		expect(getPalette('kirokaze').stops).toEqual(['#e2f3e4', '#94e344', '#46878f', '#332c50']);
		expect(getPalette('nostalgia').stops).toEqual(['#d0d058', '#a0a840', '#708028', '#405010']);
		expect(getPalette('spacehaze').stops).toEqual(['#f8e3c4', '#cc3495', '#6b1fb1', '#0b0630']);
		expect(getPalette('coldfire').stops).toEqual(['#f6c6a8', '#d17c7c', '#5b768d', '#46425e']);
		expect(getPalette('purpledawn').stops).toEqual(['#eefded', '#9a7bbc', '#2d757e', '#001b2e']);
		expect(getPalette('coral-4').stops).toEqual(['#ffd0a4', '#f4949c', '#7c9aac', '#68518a']);
		expect(getPalette('honeygb').stops).toEqual(['#e9f5da', '#f0b695', '#877286', '#3e3a42']);
	});

	it('returns valid random palette ids and filter modes on refresh', () => {
		const validIds = new Set(PALETTES.map((p) => p.id));
		for (let i = 0; i < 30; i++) {
			expect(validIds.has(getRandomPaletteId())).toBe(true);
			expect(['scanline', 'dither']).toContain(getRandomFilterMode());
		}
	});
});

describe('bayer 4x4 dithering', () => {
	it('lifts dim indoor midtones while clamping to [0, 1]', () => {
		expect(shapePortraitLuminance(0, 0, 0)).toBeGreaterThanOrEqual(0);
		expect(shapePortraitLuminance(255, 255, 255)).toBe(1);
		expect(shapePortraitLuminance(128, 128, 128)).toBeGreaterThan(0.5);
	});

	it('quantizes every pixel strictly into the active 4 Lospec palette RGB stops', () => {
		const palette = getPalette('kirokaze');
		const allowed = new Set(palette.rgbStops.map(([r, g, b]) => `${r},${g},${b}`));

		const width = 8;
		const height = 8;
		const data = new Uint8ClampedArray(width * height * 4);
		for (let i = 0; i < width * height; i++) {
			const v = Math.floor((i / (width * height - 1)) * 255);
			data[i * 4] = v;
			data[i * 4 + 1] = v;
			data[i * 4 + 2] = v;
			data[i * 4 + 3] = 255;
		}

		applyBayerDither4Color(data, width, height, palette.rgbStops);

		const seen = new Set<string>();
		for (let i = 0; i < width * height; i++) {
			const key = `${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]}`;
			expect(allowed.has(key)).toBe(true);
			expect(data[i * 4 + 3]).toBe(255);
			seen.add(key);
		}
		expect(seen.size).toBe(4);
	});

	it('applies palette-tinted monochrome with periodic horizontal TV scanline darkening', () => {
		const palette = getPalette('ice-cream');
		const width = 4;
		const height = 6;
		const data = new Uint8ClampedArray(width * height * 4);
		// Fill solid white so scanline rows vs clear rows are directly comparable
		data.fill(255);

		applyScanlineMonoTone(data, width, height, palette.rgbStops[0], palette.rgbStops[3], 6, 2);

		// Row 0 is a scanline row (darkened); Row 3 is an un-darkened highlight row matching c0
		const row0R = data[0];
		const row3R = data[3 * width * 4];
		const row3G = data[3 * width * 4 + 1];
		const row3B = data[3 * width * 4 + 2];

		expect([row3R, row3G, row3B]).toEqual([...palette.rgbStops[0]]);
		expect(row0R).toBeLessThan(row3R);
	});
});

describe('phrases', () => {
	it('keeps every starter phrase crisp for 9:16 Departure Mono', () => {
		expect(PHRASES.length).toBeGreaterThanOrEqual(40);
		for (const phrase of PHRASES) {
			expect(phrase.text.length).toBeGreaterThanOrEqual(14);
			expect(phrase.text.length).toBeLessThanOrEqual(48);
		}
	});

	it('avoids immediate repeats when shuffling', () => {
		const battlePool = getPhrasesByVibe('battle');
		expect(battlePool.length).toBeGreaterThan(1);
		const first = battlePool[0];
		for (let i = 0; i < 20; i++) {
			expect(getRandomPhrase(first.id, 'battle').id).not.toBe(first.id);
		}
	});

	it('visits every phrase once per cycle in the Fisher-Yates shuffle deck with zero duplicates', () => {
		const deck = createPhraseDeck(PHRASES);
		const seen = new Set<string>();
		let lastId: string | undefined;

		for (let i = 0; i < PHRASES.length; i++) {
			const drawn = deck.next(lastId);
			seen.add(drawn.id);
			lastId = drawn.id;
		}
		expect(seen.size).toBe(PHRASES.length);

		// First draw of the next reshuffled bag must not repeat the last phrase of the prior bag
		const nextCycleFirst = deck.next(lastId);
		expect(nextCycleFirst.id).not.toBe(lastId);
	});
});

describe('computeCoverCrop', () => {
	it('center-crops landscape 16:9 video horizontally into 9:16', () => {
		const crop = computeCoverCrop(1280, 720, TARGET_ASPECT);
		expect(crop.sy).toBe(0);
		expect(crop.sh).toBe(720);
		expect(crop.sw).toBeCloseTo(405, 5);
		expect(crop.sx).toBeCloseTo((1280 - 405) / 2, 5);
	});

	it('passes exact 9:16 source through untouched', () => {
		const crop = computeCoverCrop(1080, 1920, TARGET_ASPECT);
		expect(crop).toEqual({ sx: 0, sy: 0, sw: 1080, sh: 1920 });
	});

	it('center-crops tall 9:19.5 source vertically into 9:16', () => {
		const crop = computeCoverCrop(900, 1950, TARGET_ASPECT);
		expect(crop.sx).toBe(0);
		expect(crop.sw).toBe(900);
		expect(crop.sh).toBeCloseTo(1600, 5);
		expect(crop.sy).toBeCloseTo(175, 5);
	});
});

describe('wrapText', () => {
	const fixedWidth = (text: string) => text.length * 10;

	it('wraps words cleanly within pixel budget', () => {
		const lines = wrapText('The party stopped to look at a dog.', 200, fixedWidth, 3);
		expect(lines).toEqual(['The party stopped to', 'look at a dog.']);
	});

	it('respects maxLines cap', () => {
		const lines = wrapText('one two three four five six seven eight', 80, fixedWidth, 2);
		expect(lines).toHaveLength(2);
	});

	it('hard-wraps a single overlong token without losing text', () => {
		const lines = wrapText('AAAAAAAAAAAA', 50, fixedWidth, 3);
		expect(lines).toEqual(['AAAAA', 'AAAAA', 'AA']);
	});

	it('preserves explicit newlines for two-line choice prompts', () => {
		const lines = wrapText('Trust this person?\n[Y] / [N]', 300, fixedWidth, 3);
		expect(lines).toEqual(['Trust this person?', '[Y] / [N]']);
	});
});

describe('storage formatters', () => {
	it('formats shot codes and export filenames with 4-digit padding', () => {
		expect(formatShotCode(1)).toBe('IMG_0001');
		expect(formatShotCode(42)).toBe('IMG_0042');
		expect(formatExportFilename(7)).toBe('sidequest-0007.png');
	});
});

describe('deploy version updater', () => {
	it('detects newer deploy versions cleanly', () => {
		expect(isNewerDeploy('1000', '1001')).toBe(true);
		expect(isNewerDeploy('1000', '1000')).toBe(false);
		expect(isNewerDeploy('1000', undefined)).toBe(false);
		expect(isNewerDeploy('1000', '')).toBe(false);
	});
});

describe('platform export detection', () => {
	it('detects iPhone and iPadOS without misclassifying Android or macOS desktop', () => {
		expect(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5)).toBe(
			true
		);
		expect(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true);
		expect(isIosDevice('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 'Linux armv8l', 5)).toBe(false);
		expect(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(
			false
		);
	});
});
