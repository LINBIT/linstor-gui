// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { subscribeLINSTORSSE } from '@app/features/requests/sse';
import { RESOURCES_VIEW_QUERY_KEY } from '@app/features/resource/hooks/useResourcesView';

export const LINSTOR_EVENT_DEBOUNCE_MS = 250;

const RESOURCE_AFFECTING_NODE_EVENTS = new Set(['node-delete', 'node-evacuate', 'node-evicted', 'node-restored']);

interface UseLINSTORNodeEventsOptions {
  enabled?: boolean;
  /** When set (e.g. on Node Detail), also refreshes that node's network interfaces. */
  node?: string;
  debounceMs?: number;
}

/**
 * Subscribes to LINSTOR's `/v1/events/nodes` SSE stream while mounted and
 * invalidates node (and, when relevant, resource) queries on live changes, and
 * all of them once the stream is back after a gap, as it may have missed any.
 */
export const useLINSTORNodeEvents = ({
  enabled = true,
  node,
  debounceMs = LINSTOR_EVENT_DEBOUNCE_MS,
}: UseLINSTORNodeEventsOptions = {}) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let invalidateResources = false;

    const flush = () => {
      timer = undefined;
      const shouldInvalidateResources = invalidateResources;
      invalidateResources = false;

      void queryClient.invalidateQueries({ queryKey: ['getNodes'] });
      void queryClient.invalidateQueries({ queryKey: ['getNodeCount'] });
      if (node) {
        void queryClient.invalidateQueries({ queryKey: ['getNetworkByNode', node] });
      }
      if (shouldInvalidateResources) {
        void queryClient.invalidateQueries({ queryKey: RESOURCES_VIEW_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: ['getStoragePool'] });
      }
    };

    const scheduleFlush = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      timer = setTimeout(flush, debounceMs);
    };

    const unsubscribe = subscribeLINSTORSSE('/v1/events/nodes', {
      onEvent: (evt) => {
        if (RESOURCE_AFFECTING_NODE_EVENTS.has(evt.event)) {
          invalidateResources = true;
        }
        scheduleFlush();
      },
      onReconnect: () => {
        invalidateResources = true;
        scheduleFlush();
      },
    });

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      unsubscribe();
    };
  }, [enabled, node, debounceMs, queryClient]);
};

interface UseLINSTORPromotionEventsOptions {
  enabled?: boolean;
  debounceMs?: number;
}

/**
 * Subscribes to LINSTOR's `/v1/events/drbd/promotion` SSE stream while mounted
 * and invalidates the shared resources view on `may-promote-change` events. The
 * view polls, so it catches up by itself with events missed during a reconnect.
 */
export const useLINSTORPromotionEvents = ({
  enabled = true,
  debounceMs = LINSTOR_EVENT_DEBOUNCE_MS,
}: UseLINSTORPromotionEventsOptions = {}) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      timer = undefined;
      void queryClient.invalidateQueries({ queryKey: RESOURCES_VIEW_QUERY_KEY });
    };

    const unsubscribe = subscribeLINSTORSSE('/v1/events/drbd/promotion', {
      onEvent: (evt) => {
        if (evt.event !== 'may-promote-change') {
          return;
        }
        if (timer !== undefined) {
          clearTimeout(timer);
        }
        timer = setTimeout(flush, debounceMs);
      },
    });

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      unsubscribe();
    };
  }, [enabled, debounceMs, queryClient]);
};
