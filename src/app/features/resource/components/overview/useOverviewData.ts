// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getResourceDefinition, ResourceDefinitionListQuery } from '@app/features/resourceDefinition';
import { useLINSTORPromotionEvents } from '@app/hooks/useLINSTOREvents';
import { useResourcesView } from '../../hooks/useResourcesView';
import { mergeOverviewRows } from './rows';

export { SYNC_POLL_MS, IDLE_POLL_MS } from '../../hooks/useResourcesView';

/** The overview's rows: the definitions matching `query`, each with its deployed volumes. */
export const useOverviewData = (query: ResourceDefinitionListQuery) => {
  useLINSTORPromotionEvents();

  const fetchResourceDefinitions = async () => {
    const data = await getResourceDefinition({
      ...query,
      with_volume_definitions: true,
    });

    return data?.data ?? [];
  };

  const {
    data: resourceDefinitions,
    isPending: rdLoading,
    refetch: refetchResourceDefinitions,
  } = useQuery({
    queryKey: ['getResourceDefinitionList', query],
    queryFn: fetchResourceDefinitions,
    // Definitions/props/layers rarely change during a sync. Polling slow keeps
    // the controller load down even on large clusters.
    refetchInterval: 10000,
  });

  // Live state (disk_state, replication_states, done_percentage, in_use) comes
  // from the shared resource list, so it can poll fast during a sync without
  // re-pulling the resource-definition payload, and the header's faulty icon
  // reads the same request instead of a second one.
  const {
    data: resourcesView,
    isPending: rvLoading,
    refetch: refetchResourcesView,
  } = useResourcesView({ fastWhileSyncing: true });

  const resourceDefinitionList = useMemo(
    () => mergeOverviewRows(resourceDefinitions, resourcesView),
    [resourceDefinitions, resourcesView],
  );

  const isPending = rdLoading || rvLoading;
  const refetch = useCallback(() => {
    void refetchResourceDefinitions();
    void refetchResourcesView();
  }, [refetchResourceDefinitions, refetchResourcesView]);

  // Awaitable twin of refetch, so a delete keeps its row busy until both lists have reloaded.
  const reloadAll = () => Promise.all([refetchResourceDefinitions(), refetchResourcesView()]);

  return { resourceDefinitionList, isPending, refetch, reloadAll };
};
