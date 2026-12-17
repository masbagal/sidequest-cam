import { applyBayerDither4Color, DITHER_HEIGHT, DITHER_WIDTH } from './bayer';
import type { CartridgeId } from './cartridges';
import { computeCoverCrop, EXPORT_HEIGHT, EXPORT_WIDTH } from './crop';
import { getThemeTokens, type Palette, type ThemeMode, type ThemeTokens } from './palettes';
import { formatShotCode } from './storage';
import { wrapText } from './text';

export interface RenderOptions {
	palette: Palette;
	themeMode: ThemeMode;
	cartridgeId: CartridgeId;
	caption: string;
	fieldTag: string;
	shotCount: number;
	capturedAt: Date;
}

const FONT_FAMILY = '"Departure Mono", monospace';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
let fontLoadPromise: Promise<void> | null = null;

export function ensureDepartureMonoLoaded(): Promise<void> {
	if (typeof document === 'undefined' || !('fonts' in document)) {
		return Promise.resolve();
	}
	if (!fontLoadPromise) {
		fontLoadPromise = Promise.all([
			document.fonts.ready,
			document.fonts.load(`400 38px ${FONT_FAMILY}`).catch(() => [])
		]).then(() => undefined);
	}
	return fontLoadPromise;
}

/**
 * Captures the current <video> frame onto an offscreen 1080x1920 canvas using
 * exact `object-fit: cover` math, mirroring horizontally when using front cam.
 */
export function captureVideoToCanvas(
	video: HTMLVideoElement,
	mirrorHorizontal: boolean
): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = EXPORT_WIDTH;
	canvas.height = EXPORT_HEIGHT;

	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;

	const vw = video.videoWidth;
	const vh = video.videoHeight;
	if (!vw || !vh) return canvas;

	const crop = computeCoverCrop(vw, vh);

	ctx.save();
	if (mirrorHorizontal) {
		ctx.translate(EXPORT_WIDTH, 0);
		ctx.scale(-1, 1);
	}
	ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	ctx.restore();

	return canvas;
}

/**
 * Captures an uploaded/imported image onto a 1080x1920 canvas with exact cover crop.
 */
export function captureImageToCanvas(image: HTMLImageElement): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = EXPORT_WIDTH;
	canvas.height = EXPORT_HEIGHT;

	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;

	const iw = image.naturalWidth || image.width;
	const ih = image.naturalHeight || image.height;
	if (!iw || !ih) return canvas;

	const crop = computeCoverCrop(iw, ih);
	ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	return canvas;
}

/**
 * Applies a subtle, palette-harmonized lo-fi handheld grade (warmth + gentle contrast).
 */
function drawGradedPhoto(
	ctx: CanvasRenderingContext2D,
	sourceFrame: HTMLCanvasElement,
	palette: Palette
): void {
	const { contrast, saturation, tintHex, tintAlpha } = palette.photoGrade;

	ctx.save();
	if ('filter' in ctx) {
		ctx.filter = `contrast(${contrast}) saturate(${saturation})`;
	}
	ctx.drawImage(sourceFrame, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	ctx.restore();

	ctx.save();
	ctx.globalAlpha = tintAlpha;
	ctx.fillStyle = tintHex;
	ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

	ctx.globalAlpha = 0.04;
	ctx.fillStyle = palette.modes.light.bg1;
	ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	ctx.restore();
}

/**
 * Draws the bayar-sendiri-inspired doubled-border JRPG `.panel` dialogue box.
 * Positioned at top-center (matching bayar-sendiri's `.panel.instruction` silhouette & safe IG Stories zone),
 * sized crisply to the text with centered Departure Mono typography and ▼ caret.
 */
function drawCutscenePanel(
	ctx: CanvasRenderingContext2D,
	tokens: ThemeTokens,
	caption: string
): void {
	const maxPanelWidth = EXPORT_WIDTH - 120; // Compact centered silhouette like bayar-sendiri
	const minPanelWidth = 460;
	const topY = 128; // Top-center safe zone (mirrors bayar-sendiri `top: 2rem` at 3x scale)
	const padX = 56;
	const padY = 38;
	const fontSize = 36;
	const lineHeight = 52;

	ctx.save();
	ctx.font = `400 ${fontSize}px ${FONT_FAMILY}`;
	ctx.textBaseline = 'top';
	ctx.textAlign = 'center';

	const displayText = caption.trim() || 'Nothing happened.';
	const maxTextWidth = maxPanelWidth - padX * 2;
	const lines = wrapText(displayText, maxTextWidth, (s) => ctx.measureText(s).width, 3);

	const widestLine = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
	const panelWidth = Math.min(
		maxPanelWidth,
		Math.max(minPanelWidth, Math.ceil(widestLine + padX * 2))
	);
	const panelHeight = padY * 2 + Math.max(1, lines.length) * lineHeight;
	const panelX = Math.round((EXPORT_WIDTH - panelWidth) / 2);
	const panelY = topY;

	// Solid theme panel fill + crisp 6px outer border (bayar-sendiri `.panel`)
	ctx.fillStyle = tokens.bg1;
	ctx.fillRect(panelX, panelY, panelWidth, panelHeight);

	ctx.lineWidth = 6;
	ctx.strokeStyle = tokens.text;
	ctx.strokeRect(panelX + 3, panelY + 3, panelWidth - 6, panelHeight - 6);

	// Inset 4px -> 12px doubled inner border (`::before` in bayar-sendiri)
	const inset = 14;
	ctx.lineWidth = 3;
	ctx.strokeStyle = tokens.divider;
	ctx.strokeRect(
		panelX + inset,
		panelY + inset,
		panelWidth - inset * 2,
		panelHeight - inset * 2
	);

	// Centered Departure Mono text
	ctx.fillStyle = tokens.text;
	const centerX = EXPORT_WIDTH / 2;
	lines.forEach((line, idx) => {
		ctx.fillText(line, centerX, panelY + padY + idx * lineHeight);
	});

	// Subtle bottom-right JRPG ▼ continue glyph inside inner border
	ctx.font = `400 24px ${FONT_FAMILY}`;
	ctx.textAlign = 'right';
	ctx.fillStyle = tokens.accent;
	ctx.fillText('▼', panelX + panelWidth - 26, panelY + panelHeight - 40);

	ctx.restore();
}

function formatFieldTimestamp(date: Date): string {
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, '0');
	const dd = String(date.getDate()).padStart(2, '0');
	const hh = String(date.getHours()).padStart(2, '0');
	const min = String(date.getMinutes()).padStart(2, '0');
	return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
}

export function formatMemoryDate(date: Date): string {
	const dd = String(date.getDate()).padStart(2, '0');
	const mon = MONTHS[date.getMonth()] ?? 'JAN';
	const yyyy = date.getFullYear();
	return `${dd} ${mon} ${yyyy}`;
}

/**
 * Draws zero-prose retro field-camera telemetry + optional 1-word tag for Field HUD.
 */
function drawFieldHudOverlay(
	ctx: CanvasRenderingContext2D,
	tokens: ThemeTokens,
	shotCount: number,
	capturedAt: Date,
	fieldTag: string
): void {
	const margin = 54;
	const cornerLen = 44;

	ctx.save();
	const corners: Array<[number, number, number, number]> = [
		[margin, margin, 1, 1],
		[EXPORT_WIDTH - margin, margin, -1, 1],
		[margin, EXPORT_HEIGHT - margin, 1, -1],
		[EXPORT_WIDTH - margin, EXPORT_HEIGHT - margin, -1, -1]
	];

	for (const [cx, cy, dx, dy] of corners) {
		ctx.strokeStyle = tokens.bg1;
		ctx.lineWidth = 9;
		ctx.beginPath();
		ctx.moveTo(cx, cy + dy * cornerLen);
		ctx.lineTo(cx, cy);
		ctx.lineTo(cx + dx * cornerLen, cy);
		ctx.stroke();

		ctx.strokeStyle = tokens.text;
		ctx.lineWidth = 5;
		ctx.beginPath();
		ctx.moveTo(cx, cy + dy * cornerLen);
		ctx.lineTo(cx, cy);
		ctx.lineTo(cx + dx * cornerLen, cy);
		ctx.stroke();
	}

	// Optional top-center 1-word tag pill (same bayar-sendiri `.panel` border language)
	const cleanTag = fieldTag.trim().toUpperCase().slice(0, 16);
	if (cleanTag) {
		ctx.font = `400 30px ${FONT_FAMILY}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const tagW = Math.max(200, Math.ceil(ctx.measureText(cleanTag).width + 64));
		const tagH = 66;
		const tagX = Math.round((EXPORT_WIDTH - tagW) / 2);
		const tagY = 104;

		ctx.fillStyle = tokens.bg1;
		ctx.fillRect(tagX, tagY, tagW, tagH);
		ctx.lineWidth = 5;
		ctx.strokeStyle = tokens.text;
		ctx.strokeRect(tagX + 2.5, tagY + 2.5, tagW - 5, tagH - 5);
		ctx.lineWidth = 2;
		ctx.strokeStyle = tokens.divider;
		ctx.strokeRect(tagX + 12, tagY + 12, tagW - 24, tagH - 24);

		ctx.fillStyle = tokens.text;
		ctx.fillText(cleanTag, EXPORT_WIDTH / 2, tagY + tagH / 2 + 2);
	}

	// Bottom telemetry panel
	const barX = 54;
	const barW = EXPORT_WIDTH - 108;
	const barH = 78;
	const barY = EXPORT_HEIGHT - 126 - barH;

	ctx.fillStyle = tokens.bg1;
	ctx.fillRect(barX, barY, barW, barH);
	ctx.lineWidth = 6;
	ctx.strokeStyle = tokens.text;
	ctx.strokeRect(barX + 3, barY + 3, barW - 6, barH - 6);
	ctx.lineWidth = 2.5;
	ctx.strokeStyle = tokens.divider;
	ctx.strokeRect(barX + 12, barY + 12, barW - 24, barH - 24);

	ctx.font = `400 32px ${FONT_FAMILY}`;
	ctx.textBaseline = 'middle';
	ctx.fillStyle = tokens.text;
	ctx.textAlign = 'left';
	ctx.fillText(formatFieldTimestamp(capturedAt), barX + 32, barY + barH / 2 + 2);

	ctx.fillStyle = tokens.accent;
	ctx.textAlign = 'right';
	ctx.fillText(formatShotCode(shotCount), barX + barW - 32, barY + barH / 2 + 2);
	ctx.restore();
}

/**
 * Renders the Dither Slip cartridge: real 4x4 ordered Bayer dither at 180x320 scaled
 * with nearest-neighbor crispness inside a tactile retro cartridge card with minimal footer.
 */
function drawDitherSlip(
	ctx: CanvasRenderingContext2D,
	sourceFrame: HTMLCanvasElement,
	palette: Palette,
	tokens: ThemeTokens,
	shotCount: number,
	capturedAt: Date
): void {
	// Outer cartridge card background in active theme surface
	ctx.fillStyle = tokens.bg1;
	ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

	// Outer doubled cartridge border
	ctx.lineWidth = 6;
	ctx.strokeStyle = tokens.text;
	ctx.strokeRect(24, 24, EXPORT_WIDTH - 48, EXPORT_HEIGHT - 48);
	ctx.lineWidth = 3;
	ctx.strokeStyle = tokens.divider;
	ctx.strokeRect(38, 38, EXPORT_WIDTH - 76, EXPORT_HEIGHT - 76);

	// Downscale sourceFrame into 180x320 internal pocket resolution
	const lowRes = document.createElement('canvas');
	lowRes.width = DITHER_WIDTH;
	lowRes.height = DITHER_HEIGHT;
	const lctx = lowRes.getContext('2d', { willReadFrequently: true });
	if (lctx) {
		lctx.drawImage(sourceFrame, 0, 0, DITHER_WIDTH, DITHER_HEIGHT);
		const imgData = lctx.getImageData(0, 0, DITHER_WIDTH, DITHER_HEIGHT);
		applyBayerDither4Color(imgData.data, DITHER_WIDTH, DITHER_HEIGHT, palette.rgbStops);
		lctx.putImageData(imgData, 0, 0);

		// Draw crisp nearest-neighbor dither window (5x integer scale: 900 x 1600)
		const winW = DITHER_WIDTH * 5; // 900
		const winH = DITHER_HEIGHT * 5; // 1600
		const winX = Math.round((EXPORT_WIDTH - winW) / 2); // 90
		const winY = 96;

		ctx.save();
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(lowRes, 0, 0, DITHER_WIDTH, DITHER_HEIGHT, winX, winY, winW, winH);
		ctx.restore();

		// Hard pixel border around the dithered screen window
		ctx.lineWidth = 6;
		ctx.strokeStyle = tokens.text;
		ctx.strokeRect(winX - 3, winY - 3, winW + 6, winH + 6);

		// Minimal cartridge footer: MEMORY #014 · 17 DEC 2026 + 4 palette chips
		const footerY = winY + winH + 56;

		ctx.save();
		ctx.font = `400 32px ${FONT_FAMILY}`;
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = tokens.text;
		const memNum = String(Math.max(1, shotCount)).padStart(3, '0');
		ctx.fillText(`MEMORY #${memNum} · ${formatMemoryDate(capturedAt)}`, winX, footerY);

		// 4 tiny square palette chips on bottom-right
		const chipSize = 24;
		const chipGap = 8;
		const totalChipsW = chipSize * 4 + chipGap * 3;
		const chipsStartX = winX + winW - totalChipsW;
		palette.stops.forEach((hex, idx) => {
			const cx = chipsStartX + idx * (chipSize + chipGap);
			const cy = footerY - chipSize / 2;
			ctx.fillStyle = hex;
			ctx.fillRect(cx, cy, chipSize, chipSize);
			ctx.lineWidth = 3;
			ctx.strokeStyle = tokens.text;
			ctx.strokeRect(cx, cy, chipSize, chipSize);
		});

		// Quiet secondary subtitle
		ctx.font = `400 22px ${FONT_FAMILY}`;
		ctx.fillStyle = tokens.divider;
		ctx.textAlign = 'left';
		ctx.fillText(`SIDEQUEST CAM · ${palette.name.toUpperCase()}`, winX, footerY + 52);
		ctx.restore();
	}
}

/**
 * Composites a complete 1080x1920 baked-in artifact onto `targetCanvas`.
 */
export async function renderArtifact(
	targetCanvas: HTMLCanvasElement,
	sourceFrame: HTMLCanvasElement,
	options: RenderOptions
): Promise<void> {
	await ensureDepartureMonoLoaded();

	targetCanvas.width = EXPORT_WIDTH;
	targetCanvas.height = EXPORT_HEIGHT;

	const ctx = targetCanvas.getContext('2d');
	if (!ctx) return;

	ctx.clearRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	const tokens = getThemeTokens(options.palette, options.themeMode);

	if (options.cartridgeId === 'dither-slip') {
		drawDitherSlip(
			ctx,
			sourceFrame,
			options.palette,
			tokens,
			options.shotCount,
			options.capturedAt
		);
		return;
	}

	ctx.imageSmoothingEnabled = true;
	drawGradedPhoto(ctx, sourceFrame, options.palette);

	if (options.cartridgeId === 'cutscene') {
		drawCutscenePanel(ctx, tokens, options.caption);
	} else {
		drawFieldHudOverlay(ctx, tokens, options.shotCount, options.capturedAt, options.fieldTag);
	}
}
