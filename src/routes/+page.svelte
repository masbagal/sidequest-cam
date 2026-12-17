<script lang="ts">
	import { applyBayerDither4Color } from '$lib/bayer';
	import {
		classifyCameraError,
		requestCameraStream,
		stopMediaStream,
		type CameraErrorInfo,
		type FacingMode
	} from '$lib/camera';
	import { computeCoverCrop } from '$lib/crop';
	import {
		canShareImageFiles,
		canvasToPngBlob,
		downloadBlob,
		isIosDevice,
		shareImageFile
	} from '$lib/export';
	import { getPalette, getRandomPaletteId, PALETTES, type PaletteId } from '$lib/palettes';
	import {
		createPhraseDeck,
		getPhrasesByVibe,
		VIBE_LABELS,
		type Phrase,
		type VibeTag
	} from '$lib/phrases';
	import {
		captureImageToCanvas,
		captureVideoToCanvas,
		renderArtifact
	} from '$lib/renderer';
	import {
		formatExportFilename,
		formatShotCode,
		getRandomFilterMode,
		incrementShotCount,
		type FilterMode
	} from '$lib/storage';

	type AppMode = 'viewfinder' | 'review';

	const LIVE_DITHER_W = 198;
	const LIVE_DITHER_H = 366;

	const VIBE_KEYS: readonly VibeTag[] = [
		'everyday',
		'food',
		'party',
		'battle',
		'dramatic',
		'oddities',
		'classics'
	];

	// App & Lospec GB Palette state (randomized on every page load/refresh)
	let mode = $state<AppMode>('viewfinder');
	let paletteId = $state<PaletteId>(getRandomPaletteId());
	let filterMode = $state<FilterMode>(getRandomFilterMode());
	let facingMode = $state<FacingMode>('environment');
	let themeOpen = $state(false);

	// Camera & always-dither live canvas state
	let videoEl = $state<HTMLVideoElement | null>(null);
	let liveDitherCanvas = $state<HTMLCanvasElement | null>(null);
	let cameraReady = $state(false);
	let cameraLoading = $state(true);
	let cameraError = $state<CameraErrorInfo | null>(null);
	let activeStream: MediaStream | null = null;
	let cameraRequestSeq = 0;

	// Capture & non-destructive review state (pre-encoded PNG Blob + <img> URL for instant save/share & iOS long-press)
	let flashActive = $state(false);
	let rawFrameCanvas = $state<HTMLCanvasElement | null>(null);
	let bakedBlob = $state<Blob | null>(null);
	let bakedFile = $state<File | null>(null);
	let previewImageUrl = $state<string | null>(null);
	let capturedShotNumber = $state(1);
	let activePreviewUrl: string | null = null;

	const ios = isIosDevice();
	const supportsFileShare = canShareImageFiles();
	// Show separate SAVE + SHARE buttons on Android/platforms where <a download> goes to Gallery;
	// on iOS, use a single SAVE / SHARE CTA (+ native long-press <img>) to avoid the Files-app trap.
	const showSeparateShare = !ios && supportsFileShare;

	// Always-Cutscene dialogue state (Fisher-Yates deck guarantees all phrases before repeating)
	const phraseDeck = createPhraseDeck();
	const initialPhrase = phraseDeck.next();
	let currentPhrase = $state<Phrase>(initialPhrase);
	let captionText = $state(initialPhrase.text);
	let pickerOpen = $state(false);
	let selectedVibe = $state<VibeTag | 'all'>('all');

	// Export & toast state
	let exporting = $state(false);
	let statusToast = $state<string | null>(null);
	let toastTimer: number | null = null;

	// Hidden photo-roll file input
	let fileInputEl = $state<HTMLInputElement | null>(null);

	const activePalette = $derived(getPalette(paletteId));
	const filteredPhrases = $derived(
		selectedVibe === 'all' ? getPhrasesByVibe() : getPhrasesByVibe(selectedVibe)
	);

	function showToast(message: string) {
		statusToast = message;
		if (toastTimer !== null) window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => {
			statusToast = null;
			toastTimer = null;
		}, 2000);
	}

	function selectPalette(id: PaletteId) {
		paletteId = id;
		themeOpen = false;
	}

	function selectFilterMode(nextMode: FilterMode) {
		filterMode = nextMode;
		themeOpen = false;
	}

	// Apply active 4-color Lospec GB palette directly to root CSS variables
	$effect(() => {
		const [c0, c1, c2, c3] = activePalette.stops;
		const root = document.documentElement;
		root.style.setProperty('--gb-0', c0);
		root.style.setProperty('--gb-1', c1);
		root.style.setProperty('--gb-2', c2);
		root.style.setProperty('--gb-3', c3);

		const themeMeta = document.querySelector('meta[name="theme-color"]');
		if (themeMeta) {
			themeMeta.setAttribute('content', c0);
		}
	});

	function stopCamera() {
		cameraRequestSeq += 1;
		stopMediaStream(activeStream);
		activeStream = null;
		cameraReady = false;
		if (videoEl) videoEl.srcObject = null;
	}

	async function startCamera(targetFacing: FacingMode) {
		const requestId = ++cameraRequestSeq;
		stopMediaStream(activeStream);
		activeStream = null;
		cameraReady = false;
		cameraLoading = true;
		cameraError = null;

		try {
			const stream = await requestCameraStream(targetFacing);
			if (requestId !== cameraRequestSeq || mode !== 'viewfinder' || document.hidden) {
				stopMediaStream(stream);
				return;
			}

			activeStream = stream;
			if (videoEl) {
				videoEl.srcObject = stream;
				await videoEl.play().catch(() => undefined);
			}
			cameraReady = true;
		} catch (err) {
			if (requestId !== cameraRequestSeq) return;
			cameraError = classifyCameraError(err);
		} finally {
			if (requestId === cameraRequestSeq) {
				cameraLoading = false;
			}
		}
	}

	// Manage camera lifecycle & visibilitychange cleanup
	$effect(() => {
		const currentMode = mode;
		const currentFacing = facingMode;

		if (currentMode === 'viewfinder' && !document.hidden) {
			void startCamera(currentFacing);
		} else {
			stopCamera();
		}

		const onVisibilityChange = () => {
			if (document.hidden) {
				stopCamera();
			} else if (mode === 'viewfinder') {
				void startCamera(facingMode);
			}
		};

		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			document.removeEventListener('visibilitychange', onVisibilityChange);
			stopCamera();
		};
	});

	// Real-time ~25fps 4x4 ordered Bayer dithering loop when in Dither mode
	$effect(() => {
		if (
			mode !== 'viewfinder' ||
			filterMode !== 'dither' ||
			!cameraReady ||
			!videoEl ||
			!liveDitherCanvas
		) {
			return;
		}

		const video = videoEl;
		const canvas = liveDitherCanvas;
		const rgbStops = activePalette.rgbStops;
		const mirror = facingMode === 'user';

		canvas.width = LIVE_DITHER_W;
		canvas.height = LIVE_DITHER_H;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;

		let rafId = 0;
		let lastTick = 0;
		const FRAME_MS = 40;

		const tick = (now: number) => {
			rafId = window.requestAnimationFrame(tick);
			if (now - lastTick < FRAME_MS) return;
			if (!video.videoWidth || !video.videoHeight) return;
			lastTick = now;

			const crop = computeCoverCrop(
				video.videoWidth,
				video.videoHeight,
				LIVE_DITHER_W / LIVE_DITHER_H
			);

			ctx.save();
			if (mirror) {
				ctx.translate(LIVE_DITHER_W, 0);
				ctx.scale(-1, 1);
			}
			ctx.drawImage(
				video,
				crop.sx,
				crop.sy,
				crop.sw,
				crop.sh,
				0,
				0,
				LIVE_DITHER_W,
				LIVE_DITHER_H
			);
			ctx.restore();

			const imgData = ctx.getImageData(0, 0, LIVE_DITHER_W, LIVE_DITHER_H);
			applyBayerDither4Color(imgData.data, LIVE_DITHER_W, LIVE_DITHER_H, rgbStops);
			ctx.putImageData(imgData, 0, 0);
		};

		rafId = window.requestAnimationFrame(tick);
		return () => window.cancelAnimationFrame(rafId);
	});

	// Non-destructive offscreen render -> pre-encoded PNG Blob & <img> ObjectURL
	$effect(() => {
		if (mode !== 'review' || !rawFrameCanvas) return;

		const source = rawFrameCanvas;
		const pal = activePalette;
		const fMode = filterMode;
		const text = captionText;
		const filename = formatExportFilename(capturedShotNumber);

		let cancelled = false;
		const delayMs = activePreviewUrl ? 120 : 0;

		const timer = window.setTimeout(() => {
			void (async () => {
				const offscreen = document.createElement('canvas');
				await renderArtifact(offscreen, source, {
					palette: pal,
					filterMode: fMode,
					caption: text
				});
				if (cancelled) return;

				const blob = await canvasToPngBlob(offscreen);
				if (cancelled) return;

				const nextUrl = URL.createObjectURL(blob);
				const prevUrl = activePreviewUrl;
				activePreviewUrl = nextUrl;

				bakedBlob = blob;
				bakedFile = new File([blob], filename, { type: 'image/png' });
				previewImageUrl = nextUrl;

				if (prevUrl) {
					URL.revokeObjectURL(prevUrl);
				}
			})();
		}, delayMs);

		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	});

	// Revoke active preview ObjectURL on unmount
	$effect(() => {
		return () => {
			if (activePreviewUrl) {
				URL.revokeObjectURL(activePreviewUrl);
				activePreviewUrl = null;
			}
		};
	});

	function flipCamera() {
		facingMode = facingMode === 'environment' ? 'user' : 'environment';
	}

	function randomizePhrase() {
		const next = phraseDeck.next(currentPhrase.id);
		currentPhrase = next;
		captionText = next.text;
	}

	function pickPhrase(phrase: Phrase) {
		currentPhrase = phrase;
		captionText = phrase.text;
		pickerOpen = false;
	}

	function enterReviewWithFrame(frame: HTMLCanvasElement) {
		rawFrameCanvas = frame;
		capturedShotNumber = incrementShotCount();
		themeOpen = false;
		pickerOpen = false;
		stopCamera();
		mode = 'review';
	}

	function handleShutter() {
		if (!videoEl || !cameraReady || videoEl.videoWidth === 0) return;
		flashActive = true;
		const captured = captureVideoToCanvas(videoEl, facingMode === 'user');
		window.setTimeout(() => {
			flashActive = false;
			enterReviewWithFrame(captured);
		}, 100);
	}

	function handleRetake() {
		themeOpen = false;
		pickerOpen = false;
		rawFrameCanvas = null;
		bakedBlob = null;
		bakedFile = null;
		if (activePreviewUrl) {
			URL.revokeObjectURL(activePreviewUrl);
			activePreviewUrl = null;
		}
		previewImageUrl = null;
		// Auto-roll a fresh phrase for the next shot
		randomizePhrase();
		mode = 'viewfinder';
	}

	function openPhotoChooser() {
		fileInputEl?.click();
	}

	function handleFileSelected(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;

		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const captured = captureImageToCanvas(img);
			URL.revokeObjectURL(url);
			enterReviewWithFrame(captured);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			showToast('COULD NOT LOAD PHOTO');
		};
		img.src = url;
	}

	function handleDirectSave() {
		if (!bakedBlob || exporting) return;
		const filename = formatExportFilename(capturedShotNumber);
		downloadBlob(bakedBlob, filename);
		showToast('SAVED!');
	}

	async function handleShare() {
		if (!bakedFile || exporting) return;
		exporting = true;
		try {
			const outcome = await shareImageFile(bakedFile);
			if (outcome === 'shared') {
				showToast('SHARED!');
			} else if (outcome === 'downloaded') {
				showToast('SAVED!');
			}
		} catch {
			showToast('EXPORT FAILED');
		} finally {
			exporting = false;
		}
	}
</script>

<input
	bind:this={fileInputEl}
	type="file"
	accept="image/*"
	class="sr-only"
	onchange={handleFileSelected}
/>

<main class="shell dot-paper">
	<div class="device-column">
		{#if mode === 'viewfinder'}
			<!-- FRAMED ALWAYS-DITHER ALWAYS-CUTSCENE VIEWFINDER -->
			<section class="screen-frame" class:flash={flashActive} aria-label="Game Boy camera viewfinder">
				<!-- Live video source (visible in Scanline mode; feeds Bayer canvas in Dither mode) -->
				<video
					bind:this={videoEl}
					class:source-video={filterMode === 'dither'}
					class:scanline-video={filterMode === 'scanline'}
					class:mirrored={facingMode === 'user'}
					autoplay
					playsinline
					muted
				></video>

				{#if filterMode === 'dither'}
					<canvas
						bind:this={liveDitherCanvas}
						class="dither-feed"
						aria-label="Live 4-color Game Boy dithered camera feed"
					></canvas>
				{:else}
					<div class="scanline-tint" aria-hidden="true"></div>
					<div class="scanline-overlay" aria-hidden="true"></div>
				{/if}

				<!-- TOP FULL-WIDTH DOUBLED-BORDER CUTSCENE BOX (100% WYSIWYG with baked PNG; tap to shuffle) -->
				<button
					type="button"
					class="gb-dialog top-dialog"
					onclick={randomizePhrase}
					aria-label="Tap to randomize RPG phrase"
				>
					<span class="dialog-copy">{captionText}</span>
					<span class="dialog-caret caret-blink" aria-hidden="true">▼</span>
				</button>

				<!-- 4 CRISP CORNER RETICLES (reference silhouette) -->
				{#if !cameraError}
					<div class="reticles" aria-hidden="true">
						<span class="corner tl"></span>
						<span class="corner tr"></span>
						<span class="corner bl"></span>
						<span class="corner br"></span>
					</div>
				{/if}

				<!-- Camera Loading / Offline State -->
				{#if cameraLoading && !cameraReady}
					<div class="status-overlay">
						<div class="gb-dialog status-box">
							<p class="status-title">WARMING UP OPTICS...</p>
							<p class="status-sub">Allow camera access or tap CHOOSE PHOTO below.</p>
						</div>
					</div>
				{:else if cameraError}
					<div class="status-overlay">
						<div class="gb-dialog status-box">
							<p class="status-title">CAMERA UNAVAILABLE</p>
							<p class="status-sub">{cameraError.message}</p>
							<div class="status-btns">
								<button
									type="button"
									class="gb-pill"
									onclick={() => void startCamera(facingMode)}
								>
									RETRY
								</button>
								<button type="button" class="gb-pill inverted" onclick={openPhotoChooser}>
									CHOOSE PHOTO
								</button>
							</div>
						</div>
					</div>
				{/if}

				<!-- LOSPEC GB THEME & STYLE POPOVER (two clean sections: STYLE + PALETTE) -->
				{#if themeOpen}
					<div class="gb-dialog theme-popover" role="dialog" aria-label="Choose style and palette">
						<div class="popover-head">
							<span>STYLE</span>
							<button type="button" class="mini-close" onclick={() => (themeOpen = false)}>
								✕
							</button>
						</div>
						<div class="filter-toggle" role="group" aria-label="Photo style">
							<button
								type="button"
								class="filter-btn"
								aria-pressed={filterMode === 'scanline'}
								onclick={() => selectFilterMode('scanline')}
							>
								TV SCANLINE
							</button>
							<button
								type="button"
								class="filter-btn"
								aria-pressed={filterMode === 'dither'}
								onclick={() => selectFilterMode('dither')}
							>
								GB DITHER
							</button>
						</div>

						<div class="popover-divider" aria-hidden="true"></div>

						<div class="section-label">PALETTE</div>
						<div class="theme-list">
							{#each PALETTES as pal (pal.id)}
								<button
									type="button"
									class="theme-item"
									aria-pressed={paletteId === pal.id}
									onclick={() => selectPalette(pal.id)}
								>
									<span class="theme-label">{pal.name.toUpperCase()}</span>
									<span class="swatch-4" aria-hidden="true">
										{#each pal.stops as stop}
											<span style:background={stop}></span>
										{/each}
									</span>
								</button>
							{/each}
						</div>
					</div>
				{/if}

				<!-- MINIMAL BOTTOM CONTROLS (matches uploaded reference!) -->
				<div class="bottom-controls">
					<div class="quick-strip">
						<button type="button" class="choose-pill" onclick={openPhotoChooser}>
							<span class="choose-label">CHOOSE PHOTO</span>
						</button>
						<button
							type="button"
							class="choose-pill"
							onclick={randomizePhrase}
							aria-label="Shuffle RPG caption"
						>
							<span class="choose-label">↻ PHRASE</span>
						</button>
					</div>

					<div class="shutter-row">
						<button
							type="button"
							class="gb-pill side-pill"
							aria-pressed={themeOpen}
							onclick={() => (themeOpen = !themeOpen)}
							aria-label="Switch Game Boy theme"
						>
							<span class="mini-4" aria-hidden="true">
								{#each activePalette.stops as stop}
									<span style:background={stop}></span>
								{/each}
							</span>
							<span>THEME</span>
						</button>

						<!-- Pixel-stepped circular "A" shutter button (exact reference silhouette) -->
						<button
							type="button"
							class="pixel-a-btn"
							disabled={!cameraReady}
							onclick={handleShutter}
							aria-label="Capture cutscene photo"
						>
							<svg
								class="pixel-a-svg"
								viewBox="0 0 16 16"
								shape-rendering="crispEdges"
								aria-hidden="true"
							>
								<!-- Stepped 16x16 pixel circle -->
								<path
									fill="var(--gb-0)"
									d="M5 0h6v1h2v1h1v1h1v2h1v6h-1v2h-1v1h-1v1h-2v1H5v-1H3v-1H2v-1H1v-2H0V5h1V3h1V2h1V1h2z"
								/>
							</svg>
							<span class="pixel-a-glyph">A</span>
						</button>

						<button
							type="button"
							class="gb-pill side-pill"
							onclick={flipCamera}
							aria-label="Flip front and back camera"
						>
							<span>FLIP</span>
						</button>
					</div>
				</div>
			</section>
		{:else}
			<!-- NON-DESTRUCTIVE REVIEW (renders pre-encoded PNG <img> for instant save/share & iOS long-press) -->
			<section class="review-stage" aria-label="Captured cutscene review">
				<header class="review-topbar">
					<button type="button" class="gb-pill retake-pill" onclick={handleRetake}>
						← RETAKE
					</button>
					{#if ios}
						<span class="ios-hint">HOLD PHOTO TO SAVE</span>
					{:else}
						<span class="shot-badge">{formatShotCode(capturedShotNumber)}</span>
					{/if}
				</header>

				<div class="canvas-holder">
					{#if previewImageUrl}
						<img
							src={previewImageUrl}
							alt="Captured Sidequest Cam cutscene artifact"
							class="baked-preview"
							class:pixelated={filterMode === 'dither'}
						/>
					{:else}
						<div class="gb-dialog baking-placeholder">BAKING 9:16 PNG...</div>
					{/if}
				</div>

				{#if statusToast}
					<div class="gb-dialog toast" role="status" aria-live="polite">
						{statusToast}
					</div>
				{/if}

				{#if themeOpen}
					<div
						class="gb-dialog theme-popover review-popover"
						role="dialog"
						aria-label="Choose style and palette"
					>
						<div class="popover-head">
							<span>STYLE</span>
							<button type="button" class="mini-close" onclick={() => (themeOpen = false)}>
								✕
							</button>
						</div>
						<div class="filter-toggle" role="group" aria-label="Photo style">
							<button
								type="button"
								class="filter-btn"
								aria-pressed={filterMode === 'scanline'}
								onclick={() => selectFilterMode('scanline')}
							>
								TV SCANLINE
							</button>
							<button
								type="button"
								class="filter-btn"
								aria-pressed={filterMode === 'dither'}
								onclick={() => selectFilterMode('dither')}
							>
								GB DITHER
							</button>
						</div>

						<div class="popover-divider" aria-hidden="true"></div>

						<div class="section-label">PALETTE</div>
						<div class="theme-list">
							{#each PALETTES as pal (pal.id)}
								<button
									type="button"
									class="theme-item"
									aria-pressed={paletteId === pal.id}
									onclick={() => selectPalette(pal.id)}
								>
									<span class="theme-label">{pal.name.toUpperCase()}</span>
									<span class="swatch-4" aria-hidden="true">
										{#each pal.stops as stop}
											<span style:background={stop}></span>
										{/each}
									</span>
								</button>
							{/each}
						</div>
					</div>
				{/if}

				{#if pickerOpen}
					<div
						class="gb-dialog picker-popover"
						role="dialog"
						aria-label="Pick an RPG phrase"
					>
						<div class="popover-head">
							<span>PICK PHRASE</span>
							<button type="button" class="mini-close" onclick={() => (pickerOpen = false)}>
								✕
							</button>
						</div>

						<div class="vibe-tabs" role="tablist">
							<button
								type="button"
								role="tab"
								class="vibe-chip"
								aria-selected={selectedVibe === 'all'}
								onclick={() => (selectedVibe = 'all')}
							>
								ALL
							</button>
							{#each VIBE_KEYS as vibe}
								<button
									type="button"
									role="tab"
									class="vibe-chip"
									aria-selected={selectedVibe === vibe}
									onclick={() => (selectedVibe = vibe)}
								>
									{VIBE_LABELS[vibe].toUpperCase()}
								</button>
							{/each}
						</div>

						<div class="phrase-list">
							{#each filteredPhrases as item (item.id)}
								<button
									type="button"
									class="phrase-row"
									class:selected={captionText === item.text}
									onclick={() => pickPhrase(item)}
								>
									{item.text}
								</button>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Minimal Floating Review Controls -->
				<div class="review-controls">
					<div class="gb-dialog caption-bar">
						<textarea
							class="caption-input"
							rows={2}
							bind:value={captionText}
							maxlength={84}
							placeholder="Type your RPG line..."
							aria-label="Edit cutscene phrase"
						></textarea>
						<button
							type="button"
							class="mini-tool"
							onclick={randomizePhrase}
							aria-label="Randomize phrase"
							title="Randomize phrase"
						>
							↻
						</button>
						<button
							type="button"
							class="mini-tool"
							aria-pressed={pickerOpen}
							onclick={() => {
								pickerOpen = !pickerOpen;
								if (pickerOpen) themeOpen = false;
							}}
						>
							LIST
						</button>
					</div>

					<div class="review-actions" class:three-col={showSeparateShare}>
						<button
							type="button"
							class="gb-pill"
							aria-pressed={themeOpen}
							onclick={() => {
								themeOpen = !themeOpen;
								if (themeOpen) pickerOpen = false;
							}}
						>
							THEME
						</button>

						{#if ios && supportsFileShare}
							<button
								type="button"
								class="gb-pill inverted"
								disabled={!bakedFile || exporting}
								onclick={() => void handleShare()}
							>
								{exporting ? 'OPENING...' : 'SAVE / SHARE'}
							</button>
						{:else if showSeparateShare}
							<button
								type="button"
								class="gb-pill inverted"
								disabled={!bakedBlob || exporting}
								onclick={handleDirectSave}
							>
								SAVE
							</button>
							<button
								type="button"
								class="gb-pill"
								disabled={!bakedFile || exporting}
								onclick={() => void handleShare()}
							>
								SHARE
							</button>
						{:else}
							<button
								type="button"
								class="gb-pill inverted"
								disabled={!bakedBlob || exporting}
								onclick={handleDirectSave}
							>
								SAVE
							</button>
						{/if}
					</div>
				</div>
			</section>
		{/if}
	</div>
</main>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.shell {
		position: fixed;
		inset: 0;
		display: flex;
		justify-content: center;
		align-items: stretch;
		padding: max(12px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom)) 12px;
	}

	.device-column {
		width: 100%;
		max-width: 460px;
		height: 100%;
		display: flex;
		flex-direction: column;
	}

	/* Reference framed screen with thick ink border + solid light-mid hard offset shadow */
	.screen-frame {
		position: relative;
		container-type: inline-size;
		flex: 1 1 auto;
		min-height: 0;
		width: 100%;
		border: 3px solid var(--gb-3);
		box-shadow: 7px 7px 0 var(--gb-1);
		background: var(--gb-3);
		overflow: hidden;
	}

	.screen-frame.flash {
		filter: brightness(6);
	}

	.source-video {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	.scanline-video {
		width: 100%;
		height: 100%;
		display: block;
		object-fit: cover;
		filter: grayscale(1) contrast(1.08);
	}

	.scanline-video.mirrored {
		transform: scaleX(-1);
	}

	.scanline-tint {
		position: absolute;
		inset: 0;
		background: var(--gb-0);
		mix-blend-mode: multiply;
		pointer-events: none;
		z-index: 1;
	}

	.scanline-overlay {
		position: absolute;
		inset: 0;
		background-image: repeating-linear-gradient(
			0deg,
			rgba(0, 0, 0, 0.16) 0px,
			rgba(0, 0, 0, 0.16) 1px,
			transparent 1px,
			transparent 3px
		);
		pointer-events: none;
		z-index: 1;
	}

	.dither-feed {
		width: 100%;
		height: 100%;
		display: block;
		object-fit: cover;
		image-rendering: pixelated;
		image-rendering: crisp-edges;
	}

	/* Top Full-Width Doubled-Border Cutscene Box — exact cqw scale matching 1080x1920 renderer.ts (FRAME_W=990) */
	.top-dialog {
		position: absolute;
		top: 4.04cqw; /* 40 / 990 */
		left: 3.636cqw; /* 36 / 990 */
		right: 3.636cqw;
		width: calc(100% - 7.272cqw);
		min-height: 24.646cqw; /* (52 + 2*68 + 56) / 990 */
		padding: 5.253cqw 5.859cqw 5.657cqw; /* 52 / 58 / 56 of 990 */
		display: flex;
		align-items: flex-start;
		text-align: left;
		z-index: 4;
	}

	.top-dialog:active {
		transform: translate(2px, 2px);
	}

	.dialog-copy {
		display: block;
		width: 100%;
		font-size: 4.848cqw; /* 48 / 990 — identical chars/line to baked PNG on every screen width */
		line-height: 1.4167; /* 68 / 48 */
		color: var(--gb-3);
		white-space: pre-line;
		word-break: break-word;
	}

	.dialog-caret {
		position: absolute;
		right: 4.242cqw; /* 42 / 990 */
		bottom: 3.232cqw; /* ~32 / 990 */
		color: var(--gb-2);
		font-size: 2.828cqw; /* 28 / 990 */
		line-height: 1;
	}

	/* 4 Corner Framing Reticles — exact cqw positioning matching baked PNG */
	.reticles {
		position: absolute;
		top: 33cqw;
		bottom: 31cqw;
		left: 9.495cqw; /* 94 / 990 */
		right: 9.495cqw;
		pointer-events: none;
		z-index: 2;
	}

	.corner {
		position: absolute;
		width: 7.677cqw; /* 76 / 990 */
		height: 7.677cqw;
		border-color: var(--gb-0);
		border-style: solid;
		border-width: 0;
	}

	.tl {
		top: 0;
		left: 0;
		border-top-width: 1.111cqw; /* 11 / 990 */
		border-left-width: 1.111cqw;
	}
	.tr {
		top: 0;
		right: 0;
		border-top-width: 1.111cqw;
		border-right-width: 1.111cqw;
	}
	.bl {
		bottom: 0;
		left: 0;
		border-bottom-width: 1.111cqw;
		border-left-width: 1.111cqw;
	}
	.br {
		bottom: 0;
		right: 0;
		border-bottom-width: 1.111cqw;
		border-right-width: 1.111cqw;
	}

	/* Loading / Error Overlay */
	.status-overlay {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 20px;
		background: var(--gb-3);
		z-index: 3;
	}

	.status-box {
		width: 100%;
		max-width: 300px;
		padding: 18px;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.status-title {
		margin: 0;
		font-size: 13px;
		letter-spacing: 0.06em;
	}

	.status-sub {
		margin: 0;
		font-size: 12px;
		line-height: 1.45;
	}

	.status-btns {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 4px;
	}

	/* Minimal Bottom Control Cluster */
	.bottom-controls {
		position: absolute;
		left: 14px;
		right: 14px;
		bottom: 18px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		z-index: 4;
	}

	.quick-strip {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
	}

	/* Exact "CHOOSE PHOTO" cream pill with dark underline from reference */
	.choose-pill {
		border: 0;
		padding: 5px 10px 6px;
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 12px;
		letter-spacing: 0.08em;
		line-height: 1;
	}

	.choose-label {
		display: inline-block;
		padding-bottom: 3px;
		border-bottom: 2px solid var(--gb-3);
	}

	.choose-pill:active {
		transform: translateY(1px);
	}

	.shutter-row {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 10px;
	}

	.side-pill {
		justify-self: center;
		min-width: 82px;
	}

	.mini-4 {
		display: inline-grid;
		grid-template-columns: repeat(4, 5px);
		height: 9px;
		border: 1px solid var(--gb-3);
	}

	/* Pixel-stepped circular "A" Shutter Button */
	.pixel-a-btn {
		position: relative;
		width: 72px;
		height: 72px;
		padding: 0;
		border: 0;
		background: transparent;
		display: grid;
		place-items: center;
		filter: drop-shadow(3px 3px 0 var(--gb-3));
	}

	.pixel-a-btn:active {
		transform: translate(3px, 3px);
		filter: none;
	}

	.pixel-a-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.pixel-a-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.pixel-a-glyph {
		position: relative;
		z-index: 1;
		font-size: 24px;
		line-height: 1;
		color: var(--gb-3);
		transform: translate(1px, 1px);
	}

	/* Theme & Phrase Popovers */
	.theme-popover,
	.picker-popover {
		position: absolute;
		left: 14px;
		right: 14px;
		bottom: 138px;
		padding: 18px 18px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		z-index: 6;
	}

	.popover-divider {
		height: 2px;
		background: var(--gb-3);
		opacity: 0.35;
		margin: 2px 0;
	}

	.section-label {
		font-size: 11px;
		letter-spacing: 0.08em;
	}

	.review-popover,
	.picker-popover {
		bottom: 128px;
	}

	.picker-popover {
		max-height: 62%;
	}

	.popover-head {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 11px;
		letter-spacing: 0.08em;
	}

	.mini-close {
		border: 2px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		padding: 1px 6px;
		font-size: 11px;
		line-height: 1.2;
	}

	.filter-toggle {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}

	.filter-btn {
		padding: 7px 8px;
		border: 2px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 11px;
		letter-spacing: 0.05em;
	}

	.filter-btn[aria-pressed='true'] {
		background: var(--gb-3);
		color: var(--gb-0);
	}

	.theme-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 260px;
		overflow-y: auto;
	}

	.theme-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 7px 10px;
		border: 2px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 11px;
		letter-spacing: 0.05em;
	}

	.theme-item[aria-pressed='true'] {
		background: var(--gb-3);
		color: var(--gb-0);
	}

	.swatch-4 {
		display: inline-grid;
		grid-template-columns: repeat(4, 14px);
		height: 14px;
		border: 1px solid var(--gb-3);
	}

	.vibe-tabs {
		flex-shrink: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.vibe-chip {
		flex-shrink: 0;
		padding: 5px 8px;
		border: 2px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 10px;
		line-height: 1.1;
		letter-spacing: 0.04em;
	}

	.vibe-chip[aria-selected='true'] {
		background: var(--gb-3);
		color: var(--gb-0);
	}

	.phrase-list {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 5px;
		overflow-y: auto;
	}

	.phrase-row {
		text-align: left;
		padding: 7px 9px;
		border: 1px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 12px;
		line-height: 1.35;
		white-space: pre-line;
	}

	.phrase-row.selected {
		background: var(--gb-3);
		color: var(--gb-0);
	}

	/* Review Stage */
	.review-stage {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 10px;
	}

	.review-topbar {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.retake-pill {
		min-height: 36px;
		padding: 6px 10px;
	}

	.ios-hint,
	.shot-badge {
		font-size: 10px;
		letter-spacing: 0.06em;
		color: var(--gb-3);
		background: var(--gb-0);
		padding: 4px 7px;
		border: 1px solid var(--gb-3);
	}

	.canvas-holder {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		animation: shutter-flash 0.1s linear normal;
	}

	.baked-preview {
		max-width: 100%;
		max-height: 100%;
		width: auto;
		height: 100%;
		object-fit: contain;
		border: 2px solid var(--gb-3);
		box-shadow: 5px 5px 0 var(--gb-1);
		display: block;
		-webkit-touch-callout: default;
		user-select: none;
	}

	.baked-preview.pixelated {
		image-rendering: pixelated;
		image-rendering: crisp-edges;
	}

	.baking-placeholder {
		padding: 18px 22px;
		font-size: 12px;
		letter-spacing: 0.06em;
	}

	.toast {
		position: absolute;
		top: 48px;
		left: 50%;
		transform: translateX(-50%);
		padding: 12px 18px;
		font-size: 12px;
		letter-spacing: 0.06em;
		z-index: 8;
		white-space: nowrap;
	}

	.review-controls {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.caption-bar {
		padding: 13px 14px;
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.caption-input {
		flex: 1 1 auto;
		min-width: 0;
		padding: 4px 6px;
		border: 0;
		background: transparent;
		color: var(--gb-3);
		font-size: 13px;
		line-height: 1.3;
		resize: none;
	}

	.caption-input:focus {
		outline: 2px solid var(--gb-2);
	}

	.mini-tool {
		flex-shrink: 0;
		padding: 5px 8px;
		border: 2px solid var(--gb-3);
		background: var(--gb-0);
		color: var(--gb-3);
		font-size: 11px;
		line-height: 1;
	}

	.mini-tool[aria-pressed='true'] {
		background: var(--gb-3);
		color: var(--gb-0);
	}

	.review-actions {
		display: grid;
		grid-template-columns: 1fr 1.6fr;
		gap: 8px;
	}

	.review-actions.three-col {
		grid-template-columns: 1fr 1.15fr 1fr;
	}

	.review-actions .gb-pill {
		min-height: 44px;
	}
</style>
