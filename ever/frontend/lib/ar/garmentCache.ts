import { Cache } from "three";

const garmentCacheWarmRequests = new Map<string, Promise<void>>();

function normalizeGarmentUrl(url: string): string {
  return url.trim();
}

export function enableGarmentCache() {
  Cache.enabled = true;
}

export function getGarmentCacheKey(url: string): string {
  return `file:${normalizeGarmentUrl(url)}`;
}

export async function warmGarmentCache(url: string): Promise<void> {
  const normalizedUrl = normalizeGarmentUrl(url);

  if (!normalizedUrl || typeof window === "undefined") {
    return;
  }

  enableGarmentCache();

  const cacheKey = getGarmentCacheKey(normalizedUrl);
  if (Cache.get(cacheKey) !== undefined) {
    return;
  }

  const existingRequest = garmentCacheWarmRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const request = fetch(normalizedUrl, {
    cache: "force-cache",
    credentials: "same-origin",
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(
          `Failed to warm garment cache (${response.status} ${response.statusText})`,
        );
      }

      const buffer = await response.arrayBuffer();
      Cache.add(cacheKey, buffer);
    })
    .finally(() => {
      garmentCacheWarmRequests.delete(cacheKey);
    });

  garmentCacheWarmRequests.set(cacheKey, request);
  return request;
}

export function warmGarmentCaches(urls: readonly string[]): void {
  if (typeof window === "undefined") {
    return;
  }

  void Promise.allSettled(urls.map((url) => warmGarmentCache(url)));
}
