export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

export function isIosDevice(
	userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
	platform: string = typeof navigator !== 'undefined' ? navigator.platform : '',
	maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
	if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
	// iPadOS 13+ reports MacIntel with multi-touch points
	if (platform === 'MacIntel' && maxTouchPoints > 1) return true;
	return false;
}

export function canShareImageFiles(): boolean {
	if (
		typeof navigator === 'undefined' ||
		typeof navigator.share !== 'function' ||
		typeof navigator.canShare !== 'function' ||
		typeof File === 'undefined'
	) {
		return false;
	}
	try {
		const probe = new File([new Uint8Array(1)], 'probe.png', { type: 'image/png' });
		return navigator.canShare({ files: [probe] });
	} catch {
		return false;
	}
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) {
				resolve(blob);
			} else {
				reject(new Error('Failed to encode PNG image from canvas.'));
			}
		}, 'image/png');
	});
}

/**
 * Triggers a direct 1-tap browser download (`<a download>`).
 * On Android Chrome / Desktop this saves straight to Downloads / Gallery without a share sheet.
 */
export function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Invokes the native OS Share Sheet synchronously with a pre-built PNG File so iOS Safari
 * never drops user-gesture activation. Falls back to direct download on non-abort failure.
 */
export async function shareImageFile(file: File): Promise<ExportOutcome> {
	if (
		typeof navigator !== 'undefined' &&
		typeof navigator.share === 'function' &&
		typeof navigator.canShare === 'function' &&
		navigator.canShare({ files: [file] })
	) {
		try {
			await navigator.share({
				files: [file],
				title: 'Sidequest Cam'
			});
			return 'shared';
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				return 'cancelled';
			}
		}
	}

	downloadBlob(file, file.name);
	return 'downloaded';
}
