const RELOAD_GUARD_KEY = 'sidequest-cam:reloaded-for-version';

export function isNewerDeploy(currentVersion: string, remoteVersion: string | undefined): boolean {
	return Boolean(remoteVersion && currentVersion && remoteVersion !== currentVersion);
}

async function clearAllCaches(): Promise<void> {
	if (typeof caches === 'undefined') return;
	const keys = await caches.keys();
	await Promise.all(keys.map((key) => caches.delete(key)));
}

/**
 * Compares the running SvelteKit bundle version against live `/_app/version.json`
 * (cache-busted with a timestamp + `cache: 'no-store'`). If Netlify has deployed a newer
 * build, clears stale caches, nudges the service worker, and reloads once safely.
 */
export async function checkForDeployUpdate(currentVersion: string): Promise<boolean> {
	if (typeof window === 'undefined' || !navigator.onLine) return false;

	try {
		// Always nudge SW registration check first
		if ('serviceWorker' in navigator) {
			const reg = await navigator.serviceWorker.getRegistration();
			if (reg?.waiting) {
				reg.waiting.postMessage({ type: 'SKIP_WAITING' });
			}
			void reg?.update().catch(() => undefined);
		}

		const res = await fetch(`/_app/version.json?t=${Date.now()}`, {
			cache: 'no-store'
		});
		if (!res.ok) return false;

		const data = (await res.json()) as { version?: string };
		if (!isNewerDeploy(currentVersion, data.version)) return false;

		const targetVersion = data.version!;

		// Loop guard: never reload repeatedly for the same target version in one session
		try {
			if (window.sessionStorage.getItem(RELOAD_GUARD_KEY) === targetVersion) {
				return false;
			}
			window.sessionStorage.setItem(RELOAD_GUARD_KEY, targetVersion);
		} catch {
			// Ignore private-mode storage restrictions
		}

		await clearAllCaches();

		if ('serviceWorker' in navigator) {
			const reg = await navigator.serviceWorker.getRegistration();
			if (reg) {
				await reg.update().catch(() => undefined);
				if (reg.waiting) {
					reg.waiting.postMessage({ type: 'SKIP_WAITING' });
				}
			}
		}

		window.location.reload();
		return true;
	} catch {
		// Offline or transient network error — keep working smoothly from cache
		return false;
	}
}
