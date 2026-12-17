<script lang="ts">
	import { version } from '$app/environment';
	import { checkForDeployUpdate } from '$lib/updater';
	import '../app.css';

	let { children } = $props();

	// Bulletproof PWA freshness: check live version.json + SW updates on boot, resume, and reconnect
	$effect(() => {
		if (typeof window === 'undefined') return;

		let reloading = false;
		const hadController = Boolean(navigator.serviceWorker?.controller);

		const onControllerChange = () => {
			if (!hadController || reloading) return;
			reloading = true;
			window.location.reload();
		};

		const triggerCheck = () => {
			if (document.hidden) return;
			void checkForDeployUpdate(version);
		};

		// Check immediately on initial open so stale PWAs self-heal right away
		triggerCheck();

		navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);
		document.addEventListener('visibilitychange', triggerCheck);
		window.addEventListener('online', triggerCheck);

		return () => {
			navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
			document.removeEventListener('visibilitychange', triggerCheck);
			window.removeEventListener('online', triggerCheck);
		};
	});
</script>

{@render children()}
