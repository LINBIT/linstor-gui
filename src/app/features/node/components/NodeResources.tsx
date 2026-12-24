// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { Empty, Skeleton, Table, Tooltip } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import type { TableProps } from '@app/components/ui';
import { useTranslation } from 'react-i18next';

import { Link } from '@app/components/Link';
import { formatBytes } from '@app/utils/size';
import { getResourceState } from '@app/utils/resource';
import type { ResourceDataType } from '@app/features/resource/types';
import { summarizeResourceSize } from '@app/features/resource/volumeSize';

interface NodeResourcesProps {
  resources: ResourceDataType[];
  /** Prefix of the resource overview route ('' or '/hci'). */
  routePrefix?: string;
  /** The resources have not arrived yet: show their shape, not "no resources". */
  loading?: boolean;
}

/** A value per volume, once each (a resource's volumes usually share a pool). */
const perVolume = (
  r: ResourceDataType,
  pick: (v: NonNullable<ResourceDataType['volumes']>[number]) => string | undefined,
) => Array.from(new Set((r.volumes ?? []).map(pick).filter(Boolean))).join(', ');

const isDiskless = (r: ResourceDataType) => !!r.flags?.some((f) => f === 'DISKLESS' || f === 'DRBD_DISKLESS');

const Count: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="min-w-[96px]">
    <div className="text-2xl font-semibold tabular-nums">{value}</div>
    <div className="text-(--text-secondary)">{label}</div>
  </div>
);

/** The resources deployed on the node: how many and in which role, then each one. */
export const NodeResources: React.FC<NodeResourcesProps> = ({ resources, routePrefix = '', loading }) => {
  const { t } = useTranslation(['node_detail', 'common', 'resource', 'volume']);

  if (loading) {
    return <Skeleton active title={false} paragraph={{ rows: 5, width: ['50%', '100%', '100%', '100%', '100%'] }} />;
  }

  if (resources.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('node_detail:no_resources')} />;
  }

  const primary = resources.filter((r) => r.state?.in_use).length;
  const diskless = resources.filter(isDiskless).length;

  const columns: TableProps<ResourceDataType>['columns'] = [
    {
      title: t('common:name'),
      key: 'name',
      dataIndex: 'name',
      sorter: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
      defaultSortOrder: 'ascend',
      showSorterTooltip: false,
      render: (name: string) => (
        <Link to={`${routePrefix}/storage-configuration/resource-overview?resource=${encodeURIComponent(name)}`}>
          {name}
        </Link>
      ),
    },
    {
      title: t('common:storage_pool'),
      key: 'storage_pool',
      render: (_, r) => perVolume(r, (v) => v.storage_pool_name),
    },
    {
      title: t('common:size'),
      key: 'size',
      sorter: (a, b) => summarizeResourceSize(a).sortKib - summarizeResourceSize(b).sortKib,
      showSorterTooltip: false,
      render: (_, r) => {
        const size = summarizeResourceSize(r);
        if (!size.label) {
          return <span className="text-(--text-secondary)">-</span>;
        }
        const text = <span className="tabular-nums">{size.label}</span>;
        if (size.usableKib == null && size.shortVolumes.length === 0) {
          return text;
        }
        const tooltipTitle = (
          <div className="tabular-nums">
            {size.allocatedKib != null && (
              <div>
                {t('volume:allocated_size')}: {formatBytes(size.allocatedKib)}
              </div>
            )}
            {size.usableKib != null && (
              <div>
                {t('volume:usable_size')}: {formatBytes(size.usableKib)}
              </div>
            )}
            {size.definitionKib != null && (
              <div>
                {t('volume:definition_size')}: {formatBytes(size.definitionKib)}
              </div>
            )}
          </div>
        );
        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Tooltip title={tooltipTitle}>{text}</Tooltip>
            {size.shortVolumes.map((volume, index) => (
              <Tag tone="warning" key={volume.volumeNumber ?? index}>
                {(r.volumes?.length ?? 0) > 1 && `#${volume.volumeNumber} `}
                {t('volume:usable_size')}: {formatBytes(volume.usableKib)}
              </Tag>
            ))}
          </span>
        );
      },
    },
    {
      title: t('volume:device_name'),
      key: 'device',
      render: (_, r) => <span className="tabular-nums">{perVolume(r, (v) => v.device_path)}</span>,
    },
    {
      title: t('common:state'),
      key: 'state',
      render: (_, r) => {
        const state = getResourceState(r);
        const isPrimary = r.state?.in_use === true;
        return (
          <span className="inline-flex flex-wrap gap-y-1">
            <Tag tone={state.includes('Inconsistent') ? 'danger' : 'info'}>{state}</Tag>
            {isPrimary && <Tag tone="info">{t('common:primary')}</Tag>}
            {!isPrimary && r.state?.open === true && (
              <Tooltip title={t('resource:open_tooltip')}>
                <Tag tone="warning">{t('resource:open')}</Tag>
              </Tooltip>
            )}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-x-8 gap-y-3">
        <Count label={t('common:resources')} value={resources.length} />
        <Count label={t('common:primary')} value={primary} />
        <Count label={t('node_detail:diskful')} value={resources.length - diskless} />
        <Count label={t('node_detail:diskless')} value={diskless} />
      </div>
      <Table<ResourceDataType>
        size="small"
        columns={columns}
        dataSource={resources}
        rowKey={(r) => r.name ?? ''}
        pagination={{
          defaultPageSize: 10,
          showSizeChanger: true,
          showTotal: (total) => t('common:total_items', { total }),
        }}
      />
    </>
  );
};
