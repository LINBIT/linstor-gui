// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  CONTROLLER_AUTH_REQUIRED_EVENT,
  clearControllerAuthToken,
  setControllerAuthRequired,
  setControllerAuthToken,
} from '@app/utils/controllerAuth';
import { parseSSEFrames, subscribeLINSTORSSE } from '../sse';

const encoder = new TextEncoder();

const makeStreamResponse = (chunks: string[], status = 200) => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
};

const makeControlledStream = () => {
  let streamController!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      streamController = c;
    },
  });
  return {
    response: new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
    push: (text: string) => streamController.enqueue(encoder.encode(text)),
    close: () => streamController.close(),
  };
};

describe('parseSSEFrames', () => {
  it('parses JSON events across LF and CRLF frames and preserves partial remainders', () => {
    const first = parseSSEFrames(
      ': keepalive\n\nevent: node-modified\ndata: {"node":{"name":"gui01"}}\n\nevent: may-promote-change\r\ndata: {"resource_name":"r1",',
    );
    expect(first.events).toEqual([
      {
        event: 'node-modified',
        data: { node: { name: 'gui01' } },
        raw: '{"node":{"name":"gui01"}}',
      },
    ]);
    expect(first.remainder).toBe('event: may-promote-change\ndata: {"resource_name":"r1",');

    const second = parseSSEFrames(`${first.remainder}"may_promote":true}\r\n\r\n`);
    expect(second.events).toEqual([
      {
        event: 'may-promote-change',
        data: { resource_name: 'r1', may_promote: true },
        raw: '{"resource_name":"r1","may_promote":true}',
      },
    ]);
    expect(second.remainder).toBe('');
  });

  it('joins multi-line data fields, defaults event name to message, and falls back to raw text', () => {
    const parsed = parseSSEFrames('data: line one\ndata: line two\n\n');
    expect(parsed.events).toEqual([
      {
        event: 'message',
        data: 'line one\nline two',
        raw: 'line one\nline two',
      },
    ]);
  });

  it('preserves a trailing lone CR split across chunks and parses lone CR line endings', () => {
    const part1 = parseSSEFrames('event: node-create\ndata: {"ok":true}\r\n\r');
    expect(part1.events).toEqual([]);
    const part2 = parseSSEFrames(`${part1.remainder}\n`);
    expect(part2.events).toEqual([{ event: 'node-create', data: { ok: true }, raw: '{"ok":true}' }]);

    // Lone CR line endings (allowed by the SSE spec).
    const loneCr = parseSSEFrames('event: node-create\rdata: {"ok":true}\r\r');
    expect(loneCr.events).toEqual([{ event: 'node-create', data: { ok: true }, raw: '{"ok":true}' }]);
    expect(loneCr.remainder).toBe('');

    // CRLF split inside a multi-line event must not prematurely split the frame.
    const split1 = parseSSEFrames('data: first\r');
    expect(split1.events).toEqual([]);
    const split2 = parseSSEFrames(`${split1.remainder}\ndata: second\r\n\r\n`);
    expect(split2.events).toEqual([{ event: 'message', data: 'first\nsecond', raw: 'first\nsecond' }]);
  });
});

describe('subscribeLINSTORSSE', () => {
  const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');

  const setVisibility = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    clearControllerAuthToken();
    setControllerAuthRequired(false);
    setVisibility('visible');
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalVisibility) {
      Object.defineProperty(document, 'visibilityState', originalVisibility);
    }
    localStorage.clear();
  });

  it('streams events with Bearer auth, custom headers, and LINSTOR_HOST base URL', async () => {
    localStorage.setItem('LINSTOR_HOST', 'https://192.168.123.200:3371/');
    setControllerAuthToken('secret-token');

    const controlled = makeControlledStream();
    const fetchMock = vi.fn().mockResolvedValue(controlled.response);
    const onEvent = vi.fn();

    const stop = subscribeLINSTORSSE('/v1/events/drbd/promotion', {
      headers: { 'Last-Event-ID': 'current' },
      fetchFn: fetchMock,
      onEvent,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://192.168.123.200:3371/v1/events/drbd/promotion');
    const headers = init.headers as Headers;
    expect(headers.get('Accept')).toBe('text/event-stream');
    expect(headers.get('Authorization')).toBe('Bearer secret-token');
    expect(headers.get('Last-Event-ID')).toBe('current');

    controlled.push(
      'event: may-promote-change\ndata: {"resource_name":"ha_fs","node_name":"gui01","may_promote":true}\n\n',
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(onEvent).toHaveBeenCalledWith({
      event: 'may-promote-change',
      data: { resource_name: 'ha_fs', node_name: 'gui01', may_promote: true },
      raw: '{"resource_name":"ha_fs","node_name":"gui01","may_promote":true}',
    });

    stop();
    expect(init.signal.aborted).toBe(true);
  });

  it('emits auth-required on 401 and waits until a token is stored before reconnecting', async () => {
    const authEvents = vi.fn();
    window.addEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, authEvents);

    const controlled = makeControlledStream();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('[]', { status: 401 }))
      .mockResolvedValueOnce(controlled.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
      initialRetryMs: 500,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(authEvents).toHaveBeenCalledTimes(1);

    // Must not keep retrying while unauthenticated.
    await vi.advanceTimersByTimeAsync(10000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Storing a token dispatches CONTROLLER_AUTH_STATE_CHANGED_EVENT and resumes.
    setControllerAuthToken('new-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1][1].headers as Headers).get('Authorization')).toBe('Bearer new-token');

    stop();
    window.removeEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, authEvents);
  });

  it('does not loop on 401 when an invalid token is stored and resumes only after a new token is set', async () => {
    setControllerAuthToken('expired-token');
    const authEvents = vi.fn();
    window.addEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, authEvents);

    const controlled = makeControlledStream();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('[]', { status: 401 }))
      .mockResolvedValueOnce(controlled.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
      initialRetryMs: 100,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authEvents).toHaveBeenCalledTimes(1);

    // Must stay paused — neither timers nor re-saving the same rejected token may retry.
    await vi.advanceTimersByTimeAsync(10000);
    setControllerAuthToken('expired-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Storing a different token resumes cleanly.
    setControllerAuthToken('fresh-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1][1].headers as Headers).get('Authorization')).toBe('Bearer fresh-token');

    stop();
    window.removeEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, authEvents);
  });

  it.each([404, 405, 501])('stops permanently when the controller replies HTTP %i', async (status) => {
    const onError = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status }));

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
      onError,
      initialRetryMs: 500,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60000);
    setVisibility('hidden');
    setVisibility('visible');
    setControllerAuthToken('another-token');
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not connect while controller auth is required and no token is stored', async () => {
    setControllerAuthRequired(true);
    const fetchMock = vi.fn();

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
    });

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).not.toHaveBeenCalled();

    stop();
  });

  it('reports event: error frames and reconnects with exponential backoff', async () => {
    const onError = vi.fn();
    const onEvent = vi.fn();
    const controlled = makeControlledStream();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeStreamResponse(['event: error\ndata: {"message":"scope error"}\n\n']))
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(controlled.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent,
      onError,
      initialRetryMs: 1000,
      maxRetryMs: 4000,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(onEvent).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith({ message: 'scope error' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // First retry after 1000 ms fails with network error.
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(2);

    // Second retry backs off to 2000 ms.
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    stop();
  });

  it('reports a reconnect once the stream is open again, not the first connection or a failed attempt', async () => {
    const onReconnect = vi.fn();
    const first = makeControlledStream();
    const second = makeControlledStream();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(first.response)
      .mockRejectedValueOnce(new Error('controller restarting'))
      .mockResolvedValueOnce(second.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
      onReconnect,
      initialRetryMs: 1000,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onReconnect).not.toHaveBeenCalled();

    first.close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(onReconnect).toHaveBeenCalledTimes(1);

    stop();
  });

  it('reports a reconnect when the first attempt failed and a later one connects', async () => {
    const onReconnect = vi.fn();
    const controlled = makeControlledStream();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(controlled.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
      onReconnect,
      initialRetryMs: 1000,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onReconnect).toHaveBeenCalledTimes(1);

    stop();
  });

  it('pauses when the tab is hidden and reconnects when visible again', async () => {
    const first = makeControlledStream();
    const second = makeControlledStream();
    const fetchMock = vi.fn().mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);

    const stop = subscribeLINSTORSSE('/v1/events/nodes', {
      fetchFn: fetchMock,
      onEvent: vi.fn(),
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    expect(firstSignal.aborted).toBe(false);

    setVisibility('hidden');
    expect(firstSignal.aborted).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setVisibility('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    stop();
  });
});
