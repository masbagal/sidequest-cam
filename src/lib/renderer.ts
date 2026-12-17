import { applyBayerDither4Color, applyScanlineMonoTone } from './bayer';
import { computeCoverCrop, EXPORT_HEIGHT, EXPORT_WIDTH } from './crop';
import type { GbPalette } from './palettes';
import type { FilterMode } from './storage';
import { wrapText } from './text';

export interface RenderOptions {
	palette: GbPalette;
	filterMode: FilterMode;
	caption: string;
}

const FONT_FAMILY = '"Departure Mono", monospace';
let fontLoadPromise: Promise<void> | null = null;

// Framed photo window inside the 1080x1920 dotted margin (exact 5x integer scale: 198x366 -> 990x1830)
const FRAME_X = 45;
const FRAME_Y = 45;
const FRAME_W = 990;
const FRAME_H = 1830;
const LOW_RES_W = 198;
const LOW_RES_H = 366;

export function ensureDepartureMonoLoaded(): Promise<void> {
	if (typeof document === 'undefined' || !('fonts' in document)) {
		return Promise.resolve();
	}
	if (!fontLoadPromise) {
		fontLoadPromise = Promise.all([
			document.fonts.ready,
			document.fonts.load(`400 48px ${FONT_FAMILY}`).catch(() => [])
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

	const crop = computeCoverCrop(vw, vh, FRAME_W / FRAME_H);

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

	const crop = computeCoverCrop(iw, ih, FRAME_W / FRAME_H);
	ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
	return canvas;
}

/**
 * Draws the outer dotted-paper Game Boy margin (c0 background + c1 square pixel dots).
 */
function drawDottedMargin(ctx: CanvasRenderingContext2D, c0: string, c1: string): void {
	ctx.fillStyle = c0;
	ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

	ctx.fillStyle = c1;
	const step = 22;
	const dot = 5;
	for (let y = 8; y < EXPORT_HEIGHT; y += step) {
		for (let x = 8; x < EXPORT_WIDTH; x += step) {
			ctx.fillRect(x, y, dot, dot);
		}
	}
}

/**
 * Draws the 4 crisp light-cream corner viewfinder brackets inside the photo window.
 */
function drawCornerReticles(ctx: CanvasRenderingContext2D, c0: string, topOffset: number): void {
	const insetX = FRAME_X + 94;
	const topY = topOffset;
	const bottomY = FRAME_Y + FRAME_H - 310;
	const arm = 76;
	const thick = 11;

	ctx.save();
	ctx.fillStyle = c0;

	// Top-left
	ctx.fillRect(insetX, topY, arm, thick);
	ctx.fillRect(insetX, topY, thick, arm);

	// Top-right
	const rightX = FRAME_X + FRAME_W - 94;
	ctx.fillRect(rightX - arm, topY, arm, thick);
	ctx.fillRect(rightX - thick, topY, thick, arm);

	// Bottom-left
	ctx.fillRect(insetX, bottomY - thick, arm, thick);
	ctx.fillRect(insetX, bottomY - arm, thick, arm);

	// Bottom-right
	ctx.fillRect(rightX - arm, bottomY - thick, arm, thick);
	ctx.fillRect(rightX - thick, bottomY - arm, thick, arm);

	ctx.restore();
}

/**
 * Draws the top full-width doubled-border JRPG Cutscene dialog box with pixel corner studs
 * and generous breathing room (matches live `.gb-dialog.top-dialog` 1:1).
 */
function drawTopCutsceneBox(
	ctx: CanvasRenderingContext2D,
	palette: GbPalette,
	caption: string
): number {
	const [c0, c1, c2, c3] = palette.stops;
	const boxX = FRAME_X + 36;
	const boxY = FRAME_Y + 40;
	const boxW = FRAME_W - 72;
	const padX = 58;
	const padTop = 52;
	const padBottom = 56;
	const fontSize = 48;
	const lineHeight = 68;

	ctx.save();
	ctx.font = `400 ${fontSize}px ${FONT_FAMILY}`;
	ctx.textBaseline = 'top';
	ctx.textAlign = 'left';

	const displayText = caption.trim() || 'Nothing happened.';
	const maxTextW = boxW - padX * 2;
	const lines = wrapText(displayText, maxTextW, (s) => ctx.measureText(s).width, 3);
	const visibleLines = Math.max(2, lines.length);
	const boxH = padTop + visibleLines * lineHeight + padBottom;

	// Hard-offset solid drop shadow
	ctx.fillStyle = c1;
	ctx.fillRect(boxX + 14, boxY + 14, boxW, boxH);

	// Outer ink frame + lightest paper fill
	ctx.fillStyle = c0;
	ctx.fillRect(boxX, boxY, boxW, boxH);

	ctx.lineWidth = 8;
	ctx.strokeStyle = c3;
	ctx.strokeRect(boxX + 4, boxY + 4, boxW - 8, boxH - 8);

	// Doubled inner ink border
	const innerInset = 20;
	ctx.lineWidth = 4;
	ctx.strokeStyle = c3;
	ctx.strokeRect(
		boxX + innerInset,
		boxY + innerInset,
		boxW - innerInset * 2,
		boxH - innerInset * 2
	);

	// 4 crisp pixel corner studs inside the inner border (classic 90s JRPG frame detail)
	const stud = 12;
	ctx.fillStyle = c3;
	ctx.fillRect(boxX + innerInset, boxY + innerInset, stud, stud);
	ctx.fillRect(boxX + boxW - innerInset - stud, boxY + innerInset, stud, stud);
	ctx.fillRect(boxX + innerInset, boxY + boxH - innerInset - stud, stud, stud);
	ctx.fillRect(
		boxX + boxW - innerInset - stud,
		boxY + boxH - innerInset - stud,
		stud,
		stud
	);

	// Left-aligned Departure Mono caption
	ctx.fillStyle = c3;
	lines.forEach((line, idx) => {
		ctx.fillText(line, boxX + padX, boxY + padTop + idx * lineHeight);
	});

	// Crisp JRPG ▼ caret cleanly aligned inside the lower-right inner margin
	ctx.font = `400 28px ${FONT_FAMILY}`;
	ctx.textAlign = 'right';
	ctx.fillStyle = c2;
	ctx.fillText('▼', boxX + boxW - 42, boxY + boxH - 60);

	ctx.restore();
	return boxY + boxH;
}

/**
 * Composites a complete 1080x1920 Game Boy Cutscene artifact in either Dither or Scanline mode.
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

	const [c0, c1, , c3] = options.palette.stops;

	// 1. Outer dotted-paper margin
	drawDottedMargin(ctx, c0, c1);

	// 2. Hard-offset frame shadow along right & bottom
	ctx.fillStyle = c1;
	ctx.fillRect(FRAME_X + 16, FRAME_Y + 16, FRAME_W, FRAME_H);

	// 3. Photo layer: either 4x4 ordered Bayer dither or smooth monochrome TV scanlines
	if (options.filterMode === 'dither') {
		const lowRes = document.createElement('canvas');
		lowRes.width = LOW_RES_W;
		lowRes.height = LOW_RES_H;
		const lctx = lowRes.getContext('2d', { willReadFrequently: true });
		if (lctx) {
			lctx.drawImage(sourceFrame, 0, 0, LOW_RES_W, LOW_RES_H);
			const imgData = lctx.getImageData(0, 0, LOW_RES_W, LOW_RES_H);
			applyBayerDither4Color(imgData.data, LOW_RES_W, LOW_RES_H, options.palette.rgbStops);
			lctx.putImageData(imgData, 0, 0);

			ctx.save();
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(lowRes, 0, 0, LOW_RES_W, LOW_RES_H, FRAME_X, FRAME_Y, FRAME_W, FRAME_H);
			ctx.restore();
		}
	} else {
		const scanCanvas = document.createElement('canvas');
		scanCanvas.width = FRAME_W;
		scanCanvas.height = FRAME_H;
		const sctx = scanCanvas.getContext('2d', { willReadFrequently: true });
		if (sctx) {
			sctx.drawImage(sourceFrame, 0, 0, FRAME_W, FRAME_H);
			const imgData = sctx.getImageData(0, 0, FRAME_W, FRAME_H);
			applyScanlineMonoTone(
				imgData.data,
				FRAME_W,
				FRAME_H,
				options.palette.rgbStops[0],
				options.palette.rgbStops[3],
				7,
				2
			);
			sctx.putImageData(imgData, 0, 0);
			ctx.drawImage(scanCanvas, FRAME_X, FRAME_Y);
		}
	}

	// 4. Outer dark ink border around the screen window
	ctx.lineWidth = 8;
	ctx.strokeStyle = c3;
	ctx.strokeRect(FRAME_X - 4, FRAME_Y - 4, FRAME_W + 8, FRAME_H + 8);

	// 5. Top full-width doubled-border Cutscene dialog box
	const dialogBottomY = drawTopCutsceneBox(ctx, options.palette, options.caption);

	// 6. Subtle framing reticles matching the viewfinder silhouette
	drawCornerReticles(ctx, c0, dialogBottomY + 86);
}
