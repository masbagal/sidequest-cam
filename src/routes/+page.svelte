<script lang="ts">
	import { applyBayerDither4Color, DITHER_HEIGHT, DITHER_WIDTH } from '$lib/bayer';
	import {
		classifyCameraError,
		requestCameraStream,
		stopMediaStream,
		type CameraErrorInfo,
		type FacingMode
	} from '$lib/camera';
	import {
		CARTRIDGES,
		DEFAULT_CARTRIDGE_ID,
		type CartridgeId
	} from '$lib/cartridges';
	import { computeCoverCrop } from '$lib/crop';
	import { exportCanvasArtifact } from '$lib/export';
	import {
		getPalette,
		getThemeTokens,
		PALETTES,
		type PaletteId,
		type ThemeMode
	} from '$lib/palettes';
	import {
		getPhrasesByVibe,
		getRandomPhrase,
		VIBE_LABELS,
		type Phrase,
		type VibeTag
	} from '$lib/phrases';
	import {
		captureImageToCanvas,
		captureVideoToCanvas,
		formatMemoryDate,
		renderArtifact
	} from '$lib/renderer';
	import {
		formatExportFilename,
		formatShotCode,
		incrementShotCount,
		readShotCount,
		readStoredPalette,
		readStoredThemeMode,
		saveStoredPalette,
		saveStoredThemeMode
	} from '$lib/storage';

	type AppMode = 'viewfinder' | 'review';

	const VIBE_KEYS: readonly VibeTag[] = [
		'everyday',
		'food',
		'party',
		'battle',
		'dramatic',
		'oddities',
		'classics'
	];

	// App & Theme state (persisted in localStorage, respecting OS dark/light by default)
	let mode = $state<AppMode>('viewfinder');
	let paletteId = $state<PaletteId>(readStoredPalette());
	let themeMode = $state<ThemeMode>(readStoredThemeMode());
	let cartridgeId = $state<CartridgeId>(DEFAULT_CARTRIDGE_ID);
	let facingMode = $state<FacingMode>('environment');
	let themeDrawerOpen = $state(false);

	// Camera state
	let videoEl = $state<HTMLVideoElement | null>(null);
	let ditherPreviewCanvas = $state<HTMLCanvasElement | null>(null);
	let cameraReady = $state(false);
	let cameraLoading = $state(true);
	let cameraError = $state<CameraErrorInfo | null>(null);
	let activeStream: MediaStream | null = null;
	let cameraRequestSeq = 0;

	// Capture & non-destructive review state
	let flashActive = $state(false);
	let rawFrameCanvas = $state<HTMLCanvasElement | null>(null);
	let previewCanvas = $state<HTMLCanvasElement | null>(null);
	let shotCount = $state(readShotCount());
	let capturedShotNumber = $state(1);
	let capturedAt = $state<Date>(new Date());

	// Cutscene & Field HUD state
	const initialPhrase = getRandomPhrase();
	let currentPhrase = $state<Phrase>(initialPhrase);
	let captionText = $state(initialPhrase.text);
	let fieldTag = $state('');
	let pickerOpen = $state(false);
	let selectedVibe = $state<VibeTag | 'all'>('all');

	// Export & toast state
	let exporting = $state(false);
	let statusToast = $state<string | null>(null);
	let toastTimer: number | null = null;

	// Hidden file input for photo import / desktop fallback
	let fileInputEl = $state<HTMLInputElement | null>(null);

	const activePalette = $derived(getPalette(paletteId));
	const activeTokens = $derived(getThemeTokens(activePalette, themeMode));
	const filteredPhrases = $derived(
		selectedVibe === 'all' ? getPhrasesByVibe() : getPhrasesByVibe(selectedVibe)
	);
	const nextShotLabel = $derived(formatShotCode(shotCount + 1));
	const nextMemoryNum = $derived(String(shotCount + 1).padStart(3, '0'));
	const liveClockLabel = $derived.by(() => {
		const d = capturedAt;
		const yyyy = d.getFullYear();
		const mm = String(d.getMonth() + 1).padStart(2, '0');
		const dd = String(d.getDate()).padStart(2, '0');
		const hh = String(d.getHours()).padStart(2, '0');
		const min = String(d.getMinutes()).padStart(2, '0');
		return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
	});

	function showToast(message: string) {
		statusToast = message;
		if (toastTimer !== null) {
			window.clearTimeout(toastTimer);
		}
		toastTimer = window.setTimeout(() => {
			statusToast = null;
			toastTimer = null;
		}, 2200);
	}

	function selectPalette(id: PaletteId) {
		paletteId = id;
		saveStoredPalette(id);
	}

	function selectThemeMode(nextMode: ThemeMode) {
		themeMode = nextMode;
		saveStoredThemeMode(nextMode);
	}

	function toggleThemeDrawer() {
		themeDrawerOpen = !themeDrawerOpen;
		if (themeDrawerOpen) pickerOpen = false;
	}

	// Sync palette + light/dark mode to <html> attributes and browser theme-color
	$effect(() => {
		document.documentElement.dataset.palette = paletteId;
		document.documentElement.dataset.theme = themeMode;
		const themeMeta = document.querySelector('meta[name="theme-color"]');
		if (themeMeta) {
			themeMeta.setAttribute('content', activeTokens.bg1);
		}
	});

	function stopCamera() {
		cameraRequestSeq += 1;
		stopMediaStream(activeStream);
		activeStream = null;
		cameraReady = false;
		if (videoEl) {
			videoEl.srcObject = null;
		}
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

	// Camera lifecycle: start/stop on mode/facingMode/visibilitychange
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

	// Real-time ~24fps 4x4 ordered Bayer live viewfinder when Dither Slip cartridge is active
	$effect(() => {
		if (
			mode !== 'viewfinder' ||
			cartridgeId !== 'dither-slip' ||
			!cameraReady ||
			!videoEl ||
			!ditherPreviewCanvas
		) {
			return;
		}

		const video = videoEl;
		const canvas = ditherPreviewCanvas;
		const rgbStops = activePalette.rgbStops;
		const mirror = facingMode === 'user';

		canvas.width = DITHER_WIDTH;
		canvas.height = DITHER_HEIGHT;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;

		let rafId = 0;
		let lastTick = 0;
		const FRAME_INTERVAL_MS = 40; // ~25fps — crisp pocket feel, gentle on mobile battery

		const tick = (now: number) => {
			rafId = window.requestAnimationFrame(tick);
			if (now - lastTick < FRAME_INTERVAL_MS) return;
			if (!video.videoWidth || !video.videoHeight) return;
			lastTick = now;

			const crop = computeCoverCrop(video.videoWidth, video.videoHeight);
			ctx.save();
			if (mirror) {
				ctx.translate(DITHER_WIDTH, 0);
				ctx.scale(-1, 1);
			}
			ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, DITHER_WIDTH, DITHER_HEIGHT);
			ctx.restore();

			const imgData = ctx.getImageData(0, 0, DITHER_WIDTH, DITHER_HEIGHT);
			applyBayerDither4Color(imgData.data, DITHER_WIDTH, DITHER_HEIGHT, rgbStops);
			ctx.putImageData(imgData, 0, 0);
		};

		rafId = window.requestAnimationFrame(tick);
		return () => window.cancelAnimationFrame(rafId);
	});

	// Live clock ticker in viewfinder
	$effect(() => {
		if (mode !== 'viewfinder') return;
		capturedAt = new Date();
		const id = window.setInterval(() => {
			capturedAt = new Date();
		}, 15_000);
		return () => window.clearInterval(id);
	});

	// Non-destructive re-render whenever palette, themeMode, cartridge, caption, or fieldTag changes
	$effect(() => {
		if (mode !== 'review' || !previewCanvas || !rawFrameCanvas) return;

		const target = previewCanvas;
		const source = rawFrameCanvas;
		const pal = activePalette;
		const tMode = themeMode;
		const cart = cartridgeId;
		const text = captionText;
		const tag = fieldTag;
		const num = capturedShotNumber;
		const at = capturedAt;

		void renderArtifact(target, source, {
			palette: pal,
			themeMode: tMode,
			cartridgeId: cart,
			caption: text,
			fieldTag: tag,
			shotCount: num,
			capturedAt: at
		});
	});

	function flipCamera() {
		facingMode = facingMode === 'environment' ? 'user' : 'environment';
	}

	function shufflePhrase() {
		const vibeFilter = selectedVibe === 'all' ? undefined : selectedVibe;
		const next = getRandomPhrase(currentPhrase.id, vibeFilter);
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
		shotCount = capturedShotNumber;
		capturedAt = new Date();

		const fresh = getRandomPhrase(currentPhrase.id);
		currentPhrase = fresh;
		captionText = fresh.text;
		pickerOpen = false;
		themeDrawerOpen = false;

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
		pickerOpen = false;
		themeDrawerOpen = false;
		rawFrameCanvas = null;
		mode = 'viewfinder';
	}

	function openPhotoImport() {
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
			showToast('COULD NOT READ IMAGE');
		};
		img.src = url;
	}

	async function handleExport() {
		if (!previewCanvas || exporting) return;
		exporting = true;
		try {
			const filename = formatExportFilename(capturedShotNumber);
			const outcome = await exportCanvasArtifact(previewCanvas, filename);
			if (outcome === 'shared') {
				showToast('SHARED!');
			} else if (outcome === 'downloaded') {
				showToast(`SAVED ${filename.toUpperCase()}`);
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

<main class="stage-outer">
	<div class="camera-app">
		{#if mode === 'viewfinder'}
			<!-- FULL-BLEED 100% VIEWFINDER (bayar-sendiri layout) -->
			<div class="media-layer" class:flash={flashActive}>
				<video
					bind:this={videoEl}
					class="live-media"
					class:mirrored={facingMode === 'user'}
					class:hidden-media={cartridgeId === 'dither-slip' && cameraReady}
					style:filter={`contrast(${activePalette.photoGrade.contrast}) saturate(${activePalette.photoGrade.saturation})`}
					autoplay
					playsinline
					muted
				></video>

				{#if cartridgeId === 'dither-slip'}
					<canvas
						bind:this={ditherPreviewCanvas}
						class="live-media dither-canvas"
						aria-label="Live 4-color Bayer dither preview"
					></canvas>
				{:else}
					<div
						class="grade-wash"
						style:background={activePalette.photoGrade.tintHex}
						style:opacity={activePalette.photoGrade.tintAlpha}
						aria-hidden="true"
					></div>
				{/if}
			</div>

			<!-- TOP-CENTER DOUBLED-BORDER DIALOG BOX (bayar-sendiri `.panel.instruction` position & shape) -->
			{#if !cameraError}
				{#if cartridgeId === 'cutscene'}
					<button
						type="button"
						class="panel instruction"
						onclick={shufflePhrase}
						aria-label="Tap to shuffle RPG dialogue preview"
					>
						<span>{captionText}</span>
						<span class="dialog-caret caret-blink" aria-hidden="true">▼</span>
					</button>
				{:else if cartridgeId === 'field-hud'}
					<div class="panel instruction hud-dialog">
						{#if fieldTag.trim()}
							<span class="hud-tag-line">{fieldTag.trim().toUpperCase()}</span>
						{/if}
						<span class="hud-meta-line">
							{liveClockLabel} · <strong class="accent-val">{nextShotLabel}</strong>
						</span>
					</div>
					<div class="reticles" aria-hidden="true">
						<span class="r tl"></span>
						<span class="r tr"></span>
						<span class="r bl"></span>
						<span class="r br"></span>
					</div>
				{:else}
					<div class="panel instruction dither-dialog">
						<span>MEMORY #{nextMemoryNum} · {formatMemoryDate(capturedAt)}</span>
					</div>
				{/if}
			{/if}

			<!-- Camera Loading / Error Overlay -->
			{#if cameraLoading && !cameraReady}
				<div class="state-overlay">
					<div class="panel state-card">
						<p class="state-title">OPENING VIEWFINDER...</p>
						<p class="state-sub">Allow camera access to begin.</p>
					</div>
				</div>
			{:else if cameraError}
				<div class="state-overlay">
					<div class="panel state-card">
						<p class="state-title">VIEWFINDER OFFLINE</p>
						<p class="state-sub">{cameraError.message}</p>
						<div class="state-actions">
							<button
								type="button"
								class="retro-btn"
								onclick={() => void startCamera(facingMode)}
							>
								RETRY
							</button>
							<button
								type="button"
								class="retro-btn secondary"
								onclick={openPhotoImport}
							>
								LOAD PHOTO
							</button>
						</div>
					</div>
				</div>
			{/if}

			<!-- FLOATING THEME SWITCHER POPOVER -->
			{#if themeDrawerOpen}
				<div class="panel theme-drawer" role="dialog" aria-label="Theme and palette switcher">
					<div class="drawer-head">
						<span>THEME &amp; PALETTE</span>
						<button
							type="button"
							class="mini-chip"
							onclick={() => (themeDrawerOpen = false)}
						>
							DONE
						</button>
					</div>

					<div class="mode-row" role="group" aria-label="Light or dark theme">
						<button
							type="button"
							class="mode-btn"
							aria-pressed={themeMode === 'light'}
							onclick={() => selectThemeMode('light')}
						>
							☀ LIGHT
						</button>
						<button
							type="button"
							class="mode-btn"
							aria-pressed={themeMode === 'dark'}
							onclick={() => selectThemeMode('dark')}
						>
							☾ DARK
						</button>
					</div>

					<div class="palette-list" role="group" aria-label="Color palette">
						{#each PALETTES as pal}
							<button
								type="button"
								class="palette-row"
								aria-pressed={paletteId === pal.id}
								onclick={() => selectPalette(pal.id)}
							>
								<span class="palette-name">{pal.name.toUpperCase()}</span>
								<span class="palette-stops" aria-hidden="true">
									{#each pal.stops as stop}
										<span style:background={stop}></span>
									{/each}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<!-- FLOATING BOTTOM CONTROLS (bayar-sendiri style over full-bleed camera) -->
			<div class="controls">
				<div class="shutter-row">
					<button
						type="button"
						class="side-btn panel"
						aria-pressed={themeDrawerOpen}
						onclick={toggleThemeDrawer}
						aria-label="Open theme switcher"
					>
						<span class="theme-dot" style:background={activeTokens.accent}></span>
						<span>THEME</span>
					</button>

					<div class="shutter-wrap">
						<button
							type="button"
							class="shutter"
							disabled={!cameraReady}
							onclick={handleShutter}
							aria-label="Take a picture"
						></button>
					</div>

					<button
						type="button"
						class="side-btn panel"
						onclick={flipCamera}
						aria-label="Flip front and back camera"
					>
						<span>FLIP</span>
					</button>
				</div>

				<div class="cart-bar panel">
					{#each CARTRIDGES as cart}
						<button
							type="button"
							class="cart-tab"
							aria-pressed={cartridgeId === cart.id}
							onclick={() => (cartridgeId = cart.id)}
						>
							{cart.shortLabel}
						</button>
					{/each}
					<button
						type="button"
						class="cart-tab roll-tab"
						onclick={openPhotoImport}
						aria-label="Import photo from roll"
					>
						ROLL
					</button>
				</div>
			</div>
		{:else}
			<!-- FULL-BLEED NON-DESTRUCTIVE REVIEW (bayar-sendiri style) -->
			<div class="media-layer review-media">
				<canvas bind:this={previewCanvas} class="baked-canvas"></canvas>
			</div>

			{#if statusToast}
				<div class="panel toast" role="status" aria-live="polite">
					{statusToast}
				</div>
			{/if}

			<!-- Floating Phrase Picker Drawer -->
			{#if pickerOpen && cartridgeId === 'cutscene'}
				<div class="panel picker-drawer" role="dialog" aria-label="Pick an RPG phrase">
					<div class="drawer-head">
						<span>CHOOSE PHRASE</span>
						<button
							type="button"
							class="mini-chip"
							onclick={() => (pickerOpen = false)}
						>
							CLOSE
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
								class="phrase-option"
								class:selected={captionText === item.text}
								onclick={() => pickPhrase(item)}
							>
								{item.text}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<!-- Floating Theme Switcher in Review Mode -->
			{#if themeDrawerOpen}
				<div class="panel theme-drawer review-theme-drawer" role="dialog" aria-label="Theme and palette switcher">
					<div class="drawer-head">
						<span>THEME &amp; PALETTE</span>
						<button
							type="button"
							class="mini-chip"
							onclick={() => (themeDrawerOpen = false)}
						>
							DONE
						</button>
					</div>

					<div class="mode-row" role="group" aria-label="Light or dark theme">
						<button
							type="button"
							class="mode-btn"
							aria-pressed={themeMode === 'light'}
							onclick={() => selectThemeMode('light')}
						>
							☀ LIGHT
						</button>
						<button
							type="button"
							class="mode-btn"
							aria-pressed={themeMode === 'dark'}
							onclick={() => selectThemeMode('dark')}
						>
							☾ DARK
						</button>
					</div>

					<div class="palette-list" role="group" aria-label="Color palette">
						{#each PALETTES as pal}
							<button
								type="button"
								class="palette-row"
								aria-pressed={paletteId === pal.id}
								onclick={() => selectPalette(pal.id)}
							>
								<span class="palette-name">{pal.name.toUpperCase()}</span>
								<span class="palette-stops" aria-hidden="true">
									{#each pal.stops as stop}
										<span style:background={stop}></span>
									{/each}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<!-- FLOATING REVIEW CONTROLS -->
			<div class="controls review-controls">
				{#if cartridgeId === 'cutscene'}
					<div class="panel editor-bar">
						<input
							type="text"
							class="editor-input"
							bind:value={captionText}
							maxlength={84}
							placeholder="Type custom RPG line..."
							aria-label="Edit cutscene dialogue caption"
						/>
						<button
							type="button"
							class="mini-action"
							onclick={shufflePhrase}
							aria-label="Shuffle phrase"
							title="Shuffle phrase"
						>
							🎲
						</button>
						<button
							type="button"
							class="mini-action"
							aria-pressed={pickerOpen}
							onclick={() => {
								pickerOpen = !pickerOpen;
								if (pickerOpen) themeDrawerOpen = false;
							}}
						>
							LIST
						</button>
					</div>
				{:else if cartridgeId === 'field-hud'}
					<div class="panel editor-bar">
						<input
							type="text"
							class="editor-input"
							bind:value={fieldTag}
							maxlength={16}
							placeholder="OPTIONAL 1-WORD TAG (E.G. WALK)"
							aria-label="Optional one-word field tag"
						/>
						{#if fieldTag}
							<button
								type="button"
								class="mini-action"
								onclick={() => (fieldTag = '')}
							>
								CLR
							</button>
						{/if}
					</div>
				{/if}

				<div class="cart-bar panel">
					{#each CARTRIDGES as cart}
						<button
							type="button"
							class="cart-tab"
							aria-pressed={cartridgeId === cart.id}
							onclick={() => {
								cartridgeId = cart.id;
								pickerOpen = false;
							}}
						>
							{cart.shortLabel}
						</button>
					{/each}
					<button
						type="button"
						class="cart-tab theme-tab"
						aria-pressed={themeDrawerOpen}
						onclick={toggleThemeDrawer}
					>
						<span class="theme-dot" style:background={activeTokens.accent}></span>
						{themeMode === 'dark' ? '☾' : '☀'}
					</button>
				</div>

				<div class="action-pair">
					<button type="button" class="retro-btn secondary" onclick={handleRetake}>
						RETAKE ⟲
					</button>
					<button
						type="button"
						class="retro-btn"
						disabled={exporting}
						onclick={() => void handleExport()}
					>
						{exporting ? 'BAKING...' : 'SAVE →'}
					</button>
				</div>
			</div>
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

	.stage-outer {
		position: fixed;
		inset: 0;
		z-index: 1;
		display: flex;
		justify-content: center;
		align-items: stretch;
	}

	.camera-app {
		position: relative;
		width: 100%;
		max-width: 480px;
		height: 100%;
		overflow: hidden;
		background: var(--color-bg-2);
	}

	@media (min-width: 500px) {
		.camera-app {
			border-left: 2px solid var(--color-text);
			border-right: 2px solid var(--color-text);
		}
	}

	.media-layer {
		position: absolute;
		inset: 0;
		background: #0e1014;
	}

	.media-layer.flash {
		filter: brightness(8);
	}

	.review-media {
		animation: shutter-flash 0.1s linear normal;
	}

	.live-media {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.live-media.mirrored {
		transform: scaleX(-1);
	}

	.hidden-media {
		opacity: 0;
		position: absolute;
		pointer-events: none;
	}

	.dither-canvas {
		image-rendering: pixelated;
		image-rendering: crisp-edges;
	}

	.grade-wash {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.baked-canvas {
		width: 100%;
		height: 100%;
		object-fit: contain;
		display: block;
		background: var(--color-bg-2);
	}

	/* Exact bayar-sendiri `.instruction` dialog box: top-centered, compact, doubled border */
	.instruction {
		position: absolute;
		top: max(1.5rem, calc(env(safe-area-inset-top) + 0.75rem));
		left: 50%;
		transform: translateX(-50%);
		width: max-content;
		max-width: calc(100% - 2.5rem);
		text-align: center;
		padding: 0.75rem 1.35rem;
		font-size: 14px;
		line-height: 1.45;
		z-index: 3;
	}

	.dialog-caret {
		margin-left: 6px;
		color: var(--color-theme-1);
		font-size: 11px;
		vertical-align: middle;
	}

	.hud-dialog {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 12px;
		letter-spacing: 0.05em;
	}

	.hud-tag-line {
		font-size: 13px;
		letter-spacing: 0.08em;
	}

	.accent-val {
		color: var(--color-theme-1);
		font-weight: 400;
	}

	.dither-dialog {
		font-size: 12px;
		letter-spacing: 0.05em;
	}

	/* Field HUD Corner Reticles */
	.reticles {
		position: absolute;
		inset: max(1rem, env(safe-area-inset-top)) 1rem 9.5rem 1rem;
		pointer-events: none;
		z-index: 2;
	}

	.r {
		position: absolute;
		width: 18px;
		height: 18px;
		border-color: var(--color-bg-1);
		border-style: solid;
		border-width: 0;
	}

	.r.tl {
		top: 0;
		left: 0;
		border-top-width: 2px;
		border-left-width: 2px;
	}
	.r.tr {
		top: 0;
		right: 0;
		border-top-width: 2px;
		border-right-width: 2px;
	}
	.r.bl {
		bottom: 0;
		left: 0;
		border-bottom-width: 2px;
		border-left-width: 2px;
	}
	.r.br {
		bottom: 0;
		right: 0;
		border-bottom-width: 2px;
		border-right-width: 2px;
	}

	/* Camera Loading / Error Overlay */
	.state-overlay {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 1.5rem;
		z-index: 4;
		background: var(--color-bg-2);
	}

	.state-card {
		width: 100%;
		max-width: 320px;
		padding: 1.25rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.state-title {
		margin: 0;
		font-size: 14px;
		letter-spacing: 0.05em;
	}

	.state-sub {
		margin: 0;
		font-size: 12px;
		line-height: 1.5;
		color: var(--color-divider);
	}

	.state-actions {
		display: flex;
		justify-content: center;
		gap: 0.75rem;
		margin-top: 0.25rem;
	}

	/* Toast */
	.toast {
		position: absolute;
		top: max(1.5rem, calc(env(safe-area-inset-top) + 0.75rem));
		left: 50%;
		transform: translateX(-50%);
		padding: 0.55rem 1rem;
		font-size: 12px;
		letter-spacing: 0.06em;
		z-index: 8;
		white-space: nowrap;
	}

	/* Floating Theme Switcher Drawer */
	.theme-drawer {
		position: absolute;
		left: 1rem;
		right: 1rem;
		bottom: max(9.6rem, calc(env(safe-area-inset-bottom) + 9rem));
		padding: 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		z-index: 7;
	}

	.review-theme-drawer {
		bottom: max(12.2rem, calc(env(safe-area-inset-bottom) + 11.4rem));
	}

	.drawer-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 11px;
		letter-spacing: 0.08em;
		color: var(--color-divider);
	}

	.mini-chip {
		padding: 3px 8px;
		border: 1px solid var(--color-text);
		background: var(--color-bg-0);
		font-size: 10px;
		letter-spacing: 0.05em;
	}

	.mode-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.mode-btn {
		padding: 8px 10px;
		border: 2px solid var(--color-text);
		background: var(--color-bg-0);
		color: var(--color-text);
		font-size: 12px;
		letter-spacing: 0.06em;
	}

	.mode-btn[aria-pressed='true'] {
		background: var(--color-text);
		color: var(--color-bg-1);
	}

	.palette-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.palette-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 10px;
		border: 1px solid var(--color-divider);
		background: var(--color-bg-0);
		color: var(--color-text);
		font-size: 12px;
		letter-spacing: 0.04em;
	}

	.palette-row[aria-pressed='true'] {
		border: 2px solid var(--color-text);
		background: var(--color-text);
		color: var(--color-bg-1);
	}

	.palette-stops {
		display: inline-grid;
		grid-template-columns: repeat(4, 14px);
		height: 14px;
		border: 1px solid var(--color-text);
	}

	/* Floating Phrase Picker Drawer */
	.picker-drawer {
		position: absolute;
		left: 1rem;
		right: 1rem;
		bottom: max(12.2rem, calc(env(safe-area-inset-bottom) + 11.4rem));
		max-height: 55%;
		padding: 0.85rem;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		z-index: 7;
	}

	.vibe-tabs {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.vibe-tabs::-webkit-scrollbar {
		display: none;
	}

	.vibe-chip {
		flex-shrink: 0;
		padding: 4px 8px;
		border: 1px solid var(--color-divider);
		background: var(--color-bg-0);
		font-size: 10px;
		letter-spacing: 0.05em;
	}

	.vibe-chip[aria-selected='true'] {
		background: var(--color-text);
		color: var(--color-bg-1);
		border-color: var(--color-text);
	}

	.phrase-list {
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.phrase-option {
		text-align: left;
		padding: 8px 10px;
		border: 1px solid var(--color-divider);
		background: var(--color-bg-0);
		font-size: 12px;
		line-height: 1.4;
	}

	.phrase-option.selected {
		background: var(--color-text);
		color: var(--color-bg-1);
		border-color: var(--color-text);
	}

	/* Floating Controls — bayar-sendiri bottom placement over full-bleed camera */
	.controls {
		position: absolute;
		bottom: max(1rem, env(safe-area-inset-bottom));
		left: 1rem;
		right: 1rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.85rem;
		z-index: 5;
		isolation: isolate;
	}

	.shutter-row {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 0.75rem;
	}

	.side-btn {
		justify-self: center;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 0.55rem 0.85rem;
		font-size: 11px;
		letter-spacing: 0.06em;
		min-width: 78px;
	}

	.side-btn[aria-pressed='true'] {
		background: var(--color-text);
		color: var(--color-bg-1);
	}

	.theme-dot {
		width: 9px;
		height: 9px;
		border: 1px solid var(--color-text);
		display: inline-block;
		flex-shrink: 0;
	}

	.shutter:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.cart-bar {
		width: 100%;
		padding: 6px;
		display: flex;
		gap: 4px;
	}

	.cart-tab {
		flex: 1 1 0;
		padding: 6px 4px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--color-text);
		font-size: 11px;
		letter-spacing: 0.04em;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
	}

	.cart-tab[aria-pressed='true'] {
		background: var(--color-text);
		color: var(--color-bg-1);
		border-color: var(--color-text);
	}

	.roll-tab,
	.theme-tab {
		flex: 0 0 auto;
		padding: 6px 9px;
		border-left: 1px solid var(--color-divider);
	}

	/* Review Floating Controls */
	.review-controls {
		gap: 0.6rem;
	}

	.editor-bar {
		width: 100%;
		padding: 7px 8px;
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.editor-input {
		flex: 1 1 auto;
		min-width: 0;
		padding: 6px 8px;
		border: 1px solid var(--color-divider);
		background: var(--color-bg-0);
		color: var(--color-text);
		font-size: 13px;
	}

	.editor-input:focus {
		outline: 2px solid var(--color-theme-1);
		outline-offset: -2px;
	}

	.mini-action {
		padding: 6px 9px;
		border: 1px solid var(--color-text);
		background: var(--color-bg-0);
		font-size: 11px;
		letter-spacing: 0.04em;
		flex-shrink: 0;
	}

	.mini-action[aria-pressed='true'] {
		background: var(--color-text);
		color: var(--color-bg-1);
	}

	.action-pair {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.85rem;
		padding-bottom: 4px;
	}
</style>
