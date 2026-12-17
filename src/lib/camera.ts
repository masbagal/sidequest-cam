export type FacingMode = 'environment' | 'user';

export type CameraErrorCode =
	| 'unsupported'
	| 'insecure-context'
	| 'permission-denied'
	| 'not-found'
	| 'in-use'
	| 'unknown';

export interface CameraErrorInfo {
	code: CameraErrorCode;
	message: string;
}

export function stopMediaStream(stream: MediaStream | null | undefined): void {
	if (!stream) return;
	for (const track of stream.getTracks()) {
		track.stop();
	}
}

export function classifyCameraError(err: unknown): CameraErrorInfo {
	if (typeof window !== 'undefined' && !window.isSecureContext) {
		return {
			code: 'insecure-context',
			message: 'Camera requires HTTPS (or localhost) on mobile browsers.'
		};
	}

	if (err instanceof DOMException) {
		if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
			return {
				code: 'permission-denied',
				message: 'Camera access was denied. Enable it in browser settings, then retry.'
			};
		}
		if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
			return {
				code: 'not-found',
				message: 'No camera hardware detected on this device.'
			};
		}
		if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
			return {
				code: 'in-use',
				message: 'Camera is busy in another app. Close it and tap retry.'
			};
		}
	}

	return {
		code: 'unknown',
		message: 'Could not open the camera viewfinder. Tap retry or load a photo.'
	};
}

/**
 * Opens a soft, lo-fi-friendly camera stream without aggressive high-res/HDR constraints
 * (honoring the "Accidental Digicam Bonus").
 */
export async function requestCameraStream(facingMode: FacingMode): Promise<MediaStream> {
	if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
		throw new DOMException('MediaDevices unavailable', 'NotSupportedError');
	}

	const preferredConstraints: MediaStreamConstraints = {
		audio: false,
		video: {
			facingMode: { ideal: facingMode },
			width: { ideal: 1280 },
			height: { ideal: 720 }
		}
	};

	try {
		return await navigator.mediaDevices.getUserMedia(preferredConstraints);
	} catch (err) {
		// Retry with minimal constraints on devices that reject ideal dimensions/facingMode
		if (
			err instanceof DOMException &&
			(err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError')
		) {
			return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
		}
		throw err;
	}
}
