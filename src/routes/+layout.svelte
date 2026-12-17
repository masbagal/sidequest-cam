<script lang="ts">
	import '../app.css';

	let { children } = $props();

	// Check for fresh Netlify deploys when returning to the installed PWA and reload cleanly
	$effect(() => {
		if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

		let reloading = false;
		const hadController = Boolean(navigator.serviceWorker.controller);

		const onControllerChange = () => {
			if (!hadController || reloading) return;
			reloading = true;
			window.location.reload();
		};

		const checkForUpdate = () => {
			if (document.hidden) return;
			void navigator.serviceWorker
				.getRegistration()
				.then((reg) => reg?.update())
				.catch(() => undefined);
		};

		navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
		document.addEventListener('visibilitychange', checkForUpdate);

		return () => {
			navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
			document.removeEventListener('visibilitychange', checkForUpdate);
		};
	});
</script>

{@render children()}
