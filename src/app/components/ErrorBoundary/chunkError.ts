// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

const CHUNK_RELOAD_PREFIX = 'linstor-gui:chunk-reload:';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Loading chunk [\w-]+ failed/i,
  /Unable to preload CSS/i,
];

/** Returns true when an error looks like a stale/missing lazy-loaded asset after a deployment. */
export const isChunkLoadError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  if (error.name === 'ChunkLoadError') return true;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(error.message));
};

/** Allows at most one automatic reload per route within the cooldown window to avoid loops. */
export const shouldAutoReloadForChunk = (routeKey: string): boolean => {
  try {
    const storageKey = `${CHUNK_RELOAD_PREFIX}${routeKey}`;
    const last = Number(sessionStorage.getItem(storageKey) || '0');
    const now = Date.now();
    if (now - last < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(storageKey, String(now));
    return true;
  } catch {
    return false;
  }
};
