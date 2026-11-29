// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { deleteNVMeExport, getNVMeoFTarget } from '../api';

import { notification, Space, Table } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import type { TableProps } from '@app/components/ui';
import { ErrorMessage, NVMeTarget } from '../types';
import { REFETCH_INTERVAL } from '@app/const/time';
import { CreateNVMEOfForm } from './CreateNVMEOfForm';
import { formatBytes } from '@app/utils/size';
import { GrowVolume } from './GrowVolume';

import { Button } from '@app/components/Button';
import { Popconfirm } from '@app/components/Popconfirm';

interface DataType {
  nqn: string;
  lun: number;
  node: string;
  status: string;
  service_ip: string;
  size: number;
  resource_group: string;
}

type NVMeoFListProp = {
  complex?: boolean;
};

export const NVMeoFList = ({ complex }: NVMeoFListProp) => {
  const { t } = useTranslation();
  const [api, contextHolder] = notification.useNotification();

  const { data, isPending, refetch } = useQuery({
    queryKey: ['getNVMeoFTarget'],
    queryFn: () => getNVMeoFTarget(),
    refetchInterval: REFETCH_INTERVAL,
  });

  const deleteTarget = useMutation({
    mutationFn: (nqn: string) => deleteNVMeExport(nqn),
    onSuccess: () => {
      api.success({
        title: t('vsan:delete_nvme_success'),
      });
      refetch();
    },
    onError: (err: ErrorMessage) => {
      api.error({
        title: err?.message,
        description: err?.detail,
        duration: 0,
      });
    },
  });

  const columns: TableProps<DataType>['columns'] = [
    {
      title: 'NQN',
      dataIndex: 'nqn',
      key: 'nqn',
    },
    {
      title: 'LUN',
      dataIndex: 'lun',
      key: 'lun',
    },
    {
      title: t('iscsi:on_node'),
      dataIndex: 'node',
      key: 'node',
    },
    {
      title: t('nfs:service_ip'),
      dataIndex: 'service_ip',
      key: 'service_ip',
    },
    {
      title: t('common:size'),
      dataIndex: 'size',
      key: 'size',
      render: (size) => {
        return <span>{formatBytes(size)}</span>;
      },
    },
    {
      title: t('common:status'),
      dataIndex: 'status',
      key: 'status',
      render: (status) => {
        const success = status === 'OK';
        return <Tag tone={success ? 'success' : 'danger'}>{status}</Tag>;
      },
      align: 'center',
    },
  ];

  if (complex) {
    columns.push({
      title: t('common:action'),
      key: 'action',
      render: (_, target) => {
        const names = target.nqn.split(':');
        const resourceName = names[names.length - 1];
        return (
          <Space>
            <GrowVolume
              resource={resourceName}
              resource_group={target.resource_group}
              current_kib={target.size}
              refetch={refetch}
            />
            <Popconfirm
              title={t('iscsi:are_you_sure_delete_target', { name: target.nqn })}
              onConfirm={() => deleteTarget.mutate(target.nqn)}
            >
              <Button danger loading={deleteTarget.isPending}>
                {t('common:delete')}
              </Button>
            </Popconfirm>
          </Space>
        );
      },
      align: 'center',
    });
  }

  const handleTargetData = (data: NVMeTarget[]): DataType[] => {
    const res: DataType[] = [];

    if (Array.isArray(data)) {
      data.forEach((t) => {
        if (t.status) {
          const temp = t.status.volumes
            ?.filter((l) => l.number !== 0)
            .map((l) => ({
              key: `${t.nqn}-${l.number}`,
              nqn: t.nqn,
              lun: l.number,
              node: t?.status?.primary ?? '-',
              status: l.state,
              service_ip: t.service_ip,
              size: t.volumes[1].size_kib,
              resource_group: t.resource_group,
            }));

          res.push(...temp);
        }
      });
    }

    return res;
  };

  return (
    <div>
      {contextHolder}
      {complex && (
        <>
          <p>{t('vsan:nvme_intro')}</p>
          <div className="mb-2.5">
            <Button onClick={() => refetch()} className="mr-2.5">
              {t('common:reload')}
            </Button>
            <CreateNVMEOfForm refetch={refetch} />
          </div>
        </>
      )}
      <Table
        bordered={false}
        columns={columns}
        dataSource={handleTargetData(data?.data ?? [])}
        loading={isPending}
        pagination={false}
      />
    </div>
  );
};
