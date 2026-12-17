export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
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

function triggerDownload(blob: Blob, filename: string): void {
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
 * Exports the baked 9:16 PNG via native Web Share API when supported (iOS Save Image /
 * WhatsApp / Instagram Stories), falling back cleanly to `<a download>` on desktop.
 */
export async function exportCanvasArtifact(
	canvas: HTMLCanvasElement,
	filename: string
): Promise<ExportOutcome> {
	const blob = await canvasToPngBlob(canvas);
	const file = new File([blob], filename, { type: 'image/png' });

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
			// Fall back to direct download if Web Share fails unexpectedly
		}
	}

	triggerDownload(blob, filename);
	return 'downloaded';
}
