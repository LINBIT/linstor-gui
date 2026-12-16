// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import {
  CONTROLLER_AUTH_STATE_CHANGED_EVENT,
  emitControllerAuthRequired,
  getControllerAuthToken,
  isControllerAuthRequired,
  withControllerAuthHeaders,
} from '@app/utils/controllerAuth';

export type LINSTORSSEPath = '/v1/events/nodes' | '/v1/events/drbd/promotion';

export type LINSTORNodeEventName =
  'node-create' | 'node-delete' | 'node-modified' | 'node-evacuate' | 'node-evicted' | 'node-restored';

export type LINSTORPromotionEventName = 'may-promote-change';

export interface LINSTORSSEEvent<T = unknown> {
  event: string;
  data: T;
  raw: string;
}

export interface LINSTORSSEOptions<T = unknown> {
  headers?: Record<string, string>;
  onEvent: (event: LINSTORSSEEvent<T>) => void;
  onError?: (error: unknown) => void;
  /**
   * The stream is open again after an earlier connection or attempt. Events sent
   * in between are lost, so whatever they keep current has to be read again.
   */
  onReconnect?: () => void;
  initialRetryMs?: number;
  maxRetryMs?: number;
  fetchFn?: typeof fetch;
}

const DEFAULT_INITIAL_RETRY_MS = 1000;
const DEFAULT_MAX_RETRY_MS = 30000;

/**
 * Splits a text buffer into complete SSE frames and the trailing partial frame.
 * Handles LF, CRLF, and lone CR line endings and ignores comment lines (starting with `:`).
 */
export const parseSSEFrames = (buffer: string): { events: LINSTORSSEEvent[]; remainder: string } => {
  // Normalize CRLF first, then hold back a single trailing CR that may pair
  // with a LF in the next chunk (without holding back a CR-CR frame boundary).
  let normalized = buffer.replace(/\r\n/g, '\n');
  let trailingCR = '';
  if (normalized.endsWith('\r') && !normalized.endsWith('\r\r')) {
    normalized = normalized.slice(0, -1);
    trailingCR = '\r';
  }
  normalized = normalized.replace(/\r/g, '\n');

  const frames = normalized.split('\n\n');
  const remainder = (frames.pop() ?? '') + trailingCR;
  const events: LINSTORSSEEvent[] = [];

  for (const frame of frames) {
    if (!frame.trim()) {
      continue;
    }

    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of frame.split('\n')) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (!line || line.startsWith(':')) {
        continue;
      }

      const colonIndex = line.indexOf(':');
      const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
      let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
      if (value.startsWith(' ')) {
        value = value.slice(1);
      }

      if (field === 'event') {
        eventName = value || 'message';
      } else if (field === 'data') {
        dataLines.push(value);
      }
    }

    if (dataLines.length === 0) {
      continue;
    }

    const raw = dataLines.join('\n');
    let data: unknown = raw;
    try {
      data = JSON.parse(raw);
    } catch {
      // Keep raw text for non-JSON payloads.
    }

    events.push({ event: eventName, data, raw });
  }

  return { events, remainder };
};

const getLINSTORBaseUrl = (): string => {
  if (typeof window === 'undefined') {
    return '';
  }
  const host = window.localStorage.getItem('LINSTOR_HOST') ?? '';
  return host.endsWith('/') ? host.slice(0, -1) : host;
};

const isDocumentHidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/**
 * Subscribes to a LINSTOR Server-Sent Events endpoint using `fetch` streaming so
 * Bearer token headers work when controller auth is enabled.
 *
 * Returns a cleanup function that closes the active stream and stops reconnects.
 */
export const subscribeLINSTORSSE = <T = unknown>(path: LINSTORSSEPath, options: LINSTORSSEOptions<T>): (() => void) => {
  const {
    headers: extraHeaders,
    onEvent,
    onError,
    onReconnect,
    initialRetryMs = DEFAULT_INITIAL_RETRY_MS,
    maxRetryMs = DEFAULT_MAX_RETRY_MS,
    fetchFn = globalThis.fetch,
  } = options;

  let disposed = false;
  let unsupported = false;
  let pausedForAuth = false;
  let attempted = false;
  let rejectedToken: string | null | undefined;
  let retryDelay = initialRetryMs;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  const clearRetryTimer = () => {
    if (retryTimer !== undefined) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
  };

  const abortActive = () => {
    if (controller) {
      controller.abort();
      controller = undefined;
    }
  };

  const scheduleReconnect = () => {
    if (disposed || unsupported || pausedForAuth || isDocumentHidden()) {
      return;
    }
    clearRetryTimer();
    const delay = retryDelay;
    retryDelay = Math.min(retryDelay * 2, maxRetryMs);
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (disposed || unsupported || pausedForAuth || isDocumentHidden() || typeof fetchFn !== 'function') {
      return;
    }

    const currentToken = getControllerAuthToken();
    const headers = withControllerAuthHeaders({
      Accept: 'text/event-stream',
      ...extraHeaders,
    });

    if (
      isControllerAuthRequired() &&
      ((!currentToken && !headers.has('Authorization')) ||
        (rejectedToken !== undefined && currentToken === rejectedToken))
    ) {
      pausedForAuth = true;
      return;
    }

    abortActive();
    const currentController = new AbortController();
    controller = currentController;

    const url = `${getLINSTORBaseUrl()}${path}`;
    let sawStreamError = false;
    const isReconnect = attempted;
    attempted = true;

    try {
      const res = await fetchFn(url, {
        headers,
        signal: currentController.signal,
      });

      if (currentController.signal.aborted || disposed) {
        return;
      }

      if (res.status === 401) {
        pausedForAuth = true;
        rejectedToken = currentToken;
        emitControllerAuthRequired();
        return;
      }

      if (res.status === 404 || res.status === 405 || res.status === 501) {
        unsupported = true;
        onError?.(new Error(`LINSTOR SSE endpoint unavailable (HTTP ${res.status})`));
        return;
      }

      if (!res.ok || !res.body) {
        throw new Error(`LINSTOR SSE HTTP ${res.status}`);
      }

      if (isReconnect) {
        onReconnect?.();
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!disposed && !currentController.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const { events, remainder } = parseSSEFrames(buffer);
        buffer = remainder;

        for (const evt of events) {
          if (evt.event === 'error') {
            sawStreamError = true;
            onError?.(evt.data);
            await reader.cancel().catch(() => undefined);
            break;
          }
          retryDelay = initialRetryMs;
          onEvent(evt as LINSTORSSEEvent<T>);
        }

        if (sawStreamError) {
          break;
        }
      }
    } catch (err) {
      if (currentController.signal.aborted || disposed) {
        return;
      }
      onError?.(err);
    } finally {
      if (controller === currentController) {
        controller = undefined;
      }
    }

    scheduleReconnect();
  };

  const handleVisibilityChange = () => {
    if (disposed || unsupported) {
      return;
    }
    if (isDocumentHidden()) {
      clearRetryTimer();
      abortActive();
    } else if (!pausedForAuth && !controller) {
      retryDelay = initialRetryMs;
      void connect();
    }
  };

  const handleAuthStateChanged = () => {
    if (disposed || unsupported) {
      return;
    }
    const currentToken = getControllerAuthToken();
    if (!isControllerAuthRequired()) {
      rejectedToken = undefined;
      pausedForAuth = false;
      clearRetryTimer();
      abortActive();
      retryDelay = initialRetryMs;
      void connect();
      return;
    }
    if (currentToken && currentToken !== rejectedToken) {
      rejectedToken = undefined;
      pausedForAuth = false;
      clearRetryTimer();
      abortActive();
      retryDelay = initialRetryMs;
      void connect();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener(CONTROLLER_AUTH_STATE_CHANGED_EVENT, handleAuthStateChanged);
  }

  void connect();

  return () => {
    disposed = true;
    clearRetryTimer();
    abortActive();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener(CONTROLLER_AUTH_STATE_CHANGED_EVENT, handleAuthStateChanged);
    }
  };
};
