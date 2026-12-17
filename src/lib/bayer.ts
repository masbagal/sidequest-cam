import type { RgbTuple } from './palettes';

/** Exact 1/6 integer divisor of 1080x1920 for razor-sharp Game Boy Pocket square pixels. */
export const DITHER_WIDTH = 180;
export const DITHER_HEIGHT = 320;

/** Classic 4x4 ordered Bayer threshold matrix (0..15). */
const BAYER_4X4 = new Uint8Array([
	0, 8, 2, 10,
	12, 4, 14, 6,
	3, 11, 1, 9,
	15, 7, 13, 5
]);

/**
 * Computes perceptual luminance in [0..1] with a portrait-friendly midtone lift
 * and gentle contrast shaping so dim indoor faces stay readable in 4-color dither.
 */
export function shapePortraitLuminance(r: number, g: number, b: number): number {
	const raw = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	const lifted = Math.pow(Math.max(0, Math.min(1, raw)), 0.88);
	const contrasted = (lifted - 0.5) * 1.14 + 0.52;
	return Math.max(0, Math.min(1, contrasted));
}

/**
 * Quantizes an RGBA pixel buffer in-place using 4x4 ordered Bayer dithering
 * into 4 palette stops ordered lightest (0) -> darkest (3).
 */
export function applyBayerDither4Color(
	data: Uint8ClampedArray,
	width: number,
	height: number,
	rgbStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple],
	spread = 0.28
): void {
	let offset = 0;
	for (let y = 0; y < height; y++) {
		const rowOffset = (y & 3) << 2;
		for (let x = 0; x < width; x++) {
			const luma = shapePortraitLuminance(data[offset], data[offset + 1], data[offset + 2]);
			const threshold = BAYER_4X4[rowOffset | (x & 3)] / 16 - 0.46875;
			const dithered = Math.max(0, Math.min(1, luma + threshold * spread));

			const level = Math.min(3, Math.floor(dithered * 4));
			const stop = rgbStops[3 - level];

			data[offset] = stop[0];
			data[offset + 1] = stop[1];
			data[offset + 2] = stop[2];
			data[offset + 3] = 255;
			offset += 4;
		}
	}
}

/**
 * Smooth palette-tinted monochrome + crisp horizontal TV scanlines (matching the
 * sepia/monochrome CRT portrait look while harmonizing highlights with the active GB palette).
 */
export function applyScanlineMonoTone(
	data: Uint8ClampedArray,
	width: number,
	height: number,
	highlightRgb: RgbTuple,
	shadowRgb: RgbTuple,
	scanlinePeriod = 6,
	scanlineBand = 2
): void {
	// Keep shadows rich & deep (blended toward pure charcoal so faces stay natural & punchy)
	const sr = Math.round(shadowRgb[0] * 0.28);
	const sg = Math.round(shadowRgb[1] * 0.28);
	const sb = Math.round(shadowRgb[2] * 0.28);

	// Highlights glow gently in the active palette's lightest paper color (c0)
	const hr = highlightRgb[0];
	const hg = highlightRgb[1];
	const hb = highlightRgb[2];

	let offset = 0;
	for (let y = 0; y < height; y++) {
		const isScanRow = y % scanlinePeriod < scanlineBand;
		const scanFactor = isScanRow ? 0.87 : 1.0;

		for (let x = 0; x < width; x++) {
			const raw = (0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]) / 255;
			// Gentle filmic contrast curve keeping skin tones smooth
			const t = Math.max(0, Math.min(1, (raw - 0.5) * 1.08 + 0.5));

			data[offset] = Math.round((sr + (hr - sr) * t) * scanFactor);
			data[offset + 1] = Math.round((sg + (hg - sg) * t) * scanFactor);
			data[offset + 2] = Math.round((sb + (hb - sb) * t) * scanFactor);
			data[offset + 3] = 255;
			offset += 4;
		}
	}
}
