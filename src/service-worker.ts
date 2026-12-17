/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE_NAME = `sidequest-cam-${version}`;
const IMMUTABLE_ASSETS = new Set([...build, ...files]);
const PRECACHE_ASSETS = ['/', ...build, ...files];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE_NAME)
			.then((cache) => cache.addAll(PRECACHE_ASSETS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
			)
			.then(() => sw.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	// 1. HTML navigations: Network-first so every Netlify deploy loads fresh immediately,
	//    falling back to cached app shell only when offline.
	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request, { cache: 'no-cache' })
				.then((response) => {
					if (response.status === 200) {
						const copy = response.clone();
						void caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
					}
					return response;
				})
				.catch(async () => {
					const cached = (await caches.match(request)) ?? (await caches.match('/'));
					return cached ?? Response.error();
				})
		);
		return;
	}

	// 2. Hashed build chunks & static files (fonts/icons): instant cache-first (version-scoped).
	if (IMMUTABLE_ASSETS.has(url.pathname)) {
		event.respondWith(
			caches.match(request).then((cached) => {
				if (cached) return cached;
				return fetch(request).then((response) => {
					if (response.status === 200) {
						const copy = response.clone();
						void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
					}
					return response;
				});
			})
		);
		return;
	}

	// 3. Everything else: Network-first with cache fallback.
	event.respondWith(
		fetch(request)
			.then((response) => {
				if (response.status === 200) {
					const copy = response.clone();
					void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
				}
				return response;
			})
			.catch(async () => {
				const cached = await caches.match(request);
				return cached ?? Response.error();
			})
	);
});
