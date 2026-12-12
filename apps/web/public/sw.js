// Minimal service worker: enables PWA install. Network-first, no offline gameplay (realtime needs the server).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
