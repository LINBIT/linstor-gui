// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { LINSTORSSEEvent, LINSTORSSEOptions, LINSTORSSEPath } from '@app/features/requests/sse';
import { RESOURCES_VIEW_QUERY_KEY } from '@app/features/resource/hooks/useResourcesView';
import { LINSTOR_EVENT_DEBOUNCE_MS, useLINSTORNodeEvents, useLINSTORPromotionEvents } from '../useLINSTOREvents';

const hoisted = vi.hoisted(() => ({
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock('@app/features/requests/sse', () => ({
  subscribeLINSTORSSE: (path: LINSTORSSEPath, options: LINSTORSSEOptions) => {
    hoisted.subscribe(path, options);
    return hoisted.unsubscribe;
  },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidateQueries, wrapper };
};

const emitOnLatest = (event: LINSTORSSEEvent) => {
  const lastCall = hoisted.subscribe.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error('subscribeLINSTORSSE was not called');
  }
  (lastCall[1] as LINSTORSSEOptions).onEvent(event);
};

describe('useLINSTORNodeEvents', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hoisted.subscribe.mockClear();
    hoisted.unsubscribe.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not subscribe when disabled', () => {
    const { wrapper } = createWrapper();
    renderHook(() => useLINSTORNodeEvents({ enabled: false }), { wrapper });
    expect(hoisted.subscribe).not.toHaveBeenCalled();
  });

  it('debounces node-modified events and invalidates node queries without touching resources view', () => {
    const { invalidateQueries, wrapper } = createWrapper();
    renderHook(() => useLINSTORNodeEvents({ node: 'gui01' }), { wrapper });

    expect(hoisted.subscribe).toHaveBeenCalledWith('/v1/events/nodes', expect.any(Object));

    emitOnLatest({ event: 'node-modified', data: { new_node: { name: 'gui01' } }, raw: '{}' });
    emitOnLatest({ event: 'node-modified', data: { new_node: { name: 'gui01' } }, raw: '{}' });

    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS - 1);
    expect(invalidateQueries).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(invalidateQueries).toHaveBeenCalledTimes(3);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodes'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodeCount'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNetworkByNode', 'gui01'] });
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: RESOURCES_VIEW_QUERY_KEY });
  });

  it.each(['node-delete', 'node-evacuate', 'node-evicted', 'node-restored'])(
    'also invalidates resource view and storage pools on %s',
    (eventName) => {
      const { invalidateQueries, wrapper } = createWrapper();
      renderHook(() => useLINSTORNodeEvents(), { wrapper });

      emitOnLatest({ event: eventName, data: { node: { name: 'gui01' } }, raw: '{}' });
      vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS);

      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodes'] });
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodeCount'] });
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: RESOURCES_VIEW_QUERY_KEY });
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getStoragePool'] });
      expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ['getResources'] });
    },
  );

  it('refetches everything node events keep current once the stream reconnects', () => {
    const { invalidateQueries, wrapper } = createWrapper();
    renderHook(() => useLINSTORNodeEvents({ node: 'gui01' }), { wrapper });

    (hoisted.subscribe.mock.calls.at(-1)![1] as LINSTORSSEOptions).onReconnect?.();
    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS);

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodes'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNodeCount'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getNetworkByNode', 'gui01'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: RESOURCES_VIEW_QUERY_KEY });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['getStoragePool'] });
  });

  it('unsubscribes and cancels pending debounce timers on unmount', () => {
    const { invalidateQueries, wrapper } = createWrapper();
    const { unmount } = renderHook(() => useLINSTORNodeEvents(), { wrapper });

    emitOnLatest({ event: 'node-create', data: {}, raw: '{}' });
    unmount();

    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS * 2);
    expect(hoisted.unsubscribe).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });
});

describe('useLINSTORPromotionEvents', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hoisted.subscribe.mockClear();
    hoisted.unsubscribe.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces may-promote-change events into a single resources-view invalidation', () => {
    const { invalidateQueries, wrapper } = createWrapper();
    renderHook(() => useLINSTORPromotionEvents(), { wrapper });

    expect(hoisted.subscribe).toHaveBeenCalledWith('/v1/events/drbd/promotion', expect.any(Object));

    emitOnLatest({ event: 'message', data: {}, raw: '{}' });
    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS);
    expect(invalidateQueries).not.toHaveBeenCalled();

    emitOnLatest({ event: 'may-promote-change', data: { resource_name: 'ha_fs', may_promote: true }, raw: '{}' });
    emitOnLatest({ event: 'may-promote-change', data: { resource_name: 'ha_fs', may_promote: false }, raw: '{}' });

    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: RESOURCES_VIEW_QUERY_KEY });
  });

  it('does not subscribe when disabled and cleans up on unmount', () => {
    const { invalidateQueries, wrapper } = createWrapper();
    renderHook(() => useLINSTORPromotionEvents({ enabled: false }), { wrapper });
    expect(hoisted.subscribe).not.toHaveBeenCalled();

    const { unmount } = renderHook(() => useLINSTORPromotionEvents(), { wrapper });
    emitOnLatest({ event: 'may-promote-change', data: {}, raw: '{}' });
    unmount();

    vi.advanceTimersByTime(LINSTOR_EVENT_DEBOUNCE_MS * 2);
    expect(hoisted.unsubscribe).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });
});
