export interface CropRect {
	sx: number;
	sy: number;
	sw: number;
	sh: number;
}

export const EXPORT_WIDTH = 1080;
export const EXPORT_HEIGHT = 1920;
export const TARGET_ASPECT = EXPORT_WIDTH / EXPORT_HEIGHT;

/**
 * Computes the exact source rectangle needed to center-crop any media frame
 * into the target aspect ratio (matching CSS `object-fit: cover`).
 */
export function computeCoverCrop(
	sourceWidth: number,
	sourceHeight: number,
	targetAspect: number = TARGET_ASPECT
): CropRect {
	if (sourceWidth <= 0 || sourceHeight <= 0) {
		return { sx: 0, sy: 0, sw: 0, sh: 0 };
	}

	const sourceAspect = sourceWidth / sourceHeight;

	if (sourceAspect > targetAspect) {
		// Source is wider than target — crop left & right evenly
		const sw = sourceHeight * targetAspect;
		const sx = (sourceWidth - sw) / 2;
		return { sx, sy: 0, sw, sh: sourceHeight };
	}

	// Source is taller than or equal to target — crop top & bottom evenly
	const sh = sourceWidth / targetAspect;
	const sy = (sourceHeight - sh) / 2;
	return { sx: 0, sy, sw: sourceWidth, sh };
}
