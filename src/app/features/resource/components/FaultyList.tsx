// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { Suspense, lazy, useEffect, useId, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Skeleton } from '@app/components/ui';
import { useTranslation } from 'react-i18next';

import { ResourceDataType } from '../types';
import { useFaultyResources } from '../hooks/useFaultyResources';
import { isFocusFaulty } from '../faultyFocus';

// The table (antd's Table with its Select, Checkbox, Radio…) is only needed
// when something is faulty; a healthy cluster's Dashboard doesn't load it.
const FaultyTable = lazy(() => import('./FaultyTable'));

const ListSkeleton = () => <Skeleton active title={false} paragraph={{ rows: 3 }} />;

export const FaultyList = () => {
  const { t } = useTranslation(['common', 'resource']);

  const { data: resources, isLoading } = useFaultyResources();

  // The header's faulty-resource icon sends you here: scroll the list into view
  // once it has its height, and again on every click (each one is a new location).
  const location = useLocation();
  const focused = isFocusFaulty(location.state);
  const sectionRef = useRef<HTMLElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (focused && !isLoading) sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [focused, isLoading, location.key]);

  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleId}
      // Clear of the sticky 72px header, with the page's own 24px gap above it.
      className="border-2 border-[color:var(--border-subtle)] rounded px-[34px] py-[30px] mt-[20px] scroll-mt-[96px]"
    >
      <h2 id={titleId} className="m-0 mb-4 text-[26px] font-semibold">
        {t('common:faulty_resource')}
      </h2>
      {/* "All healthy" only once the resources are known to be. */}
      {isLoading ? (
        <ListSkeleton />
      ) : resources?.length ? (
        <Suspense fallback={<ListSkeleton />}>
          <FaultyTable resources={resources as ResourceDataType[]} />
        </Suspense>
      ) : (
        <div className="mt-[20px] text-[var(--text-muted)]">{t('common:all_resources_are_healthy')}</div>
      )}
    </section>
  );
};
