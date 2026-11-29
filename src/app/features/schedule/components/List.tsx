// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState, type ComponentProps } from 'react';
import { Form, Space, Table, Dropdown } from '@app/components/ui';
import { Input } from '@app/components/Input';
import type { TableProps } from '@app/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MoreOutlined } from '@ant-design/icons';

import { deleteSchedule, getScheduleList } from '../api';
import { SearchForm } from '@app/components/SearchForm';
import ScheduleModal from './ScheduleModal';
import { Popconfirm } from '@app/components/Popconfirm';
import { deletingRowClass, useDeleteAction } from '@app/hooks/useDeleteAction';
import { ActionColumnTitle } from '@app/components/ActionColumnTitle';

export const List = () => {
  const [form] = Form.useForm();
  const [searchName, setSearchName] = useState<string>('');
  // The schedule whose Edit dialog is up. The menu entry opens it, so the whole
  // menu row is the click target; the dialog lives here, out of the menu.
  const [editing, setEditing] = useState<{
    schedule: NonNullable<ComponentProps<typeof ScheduleModal>['schedule']>;
    open: boolean;
  }>();
  const { t } = useTranslation(['remote', 'common']);

  const {
    isPending,
    refetch,
    data: dataList,
  } = useQuery({
    queryKey: ['getScheduleList'],
    queryFn: async () => {
      const res = await getScheduleList();

      return res?.data?.data;
    },
  });

  const del = useDeleteAction<{ schedule_name: string }>({
    remove: (schedule) => deleteSchedule(schedule.schedule_name),
    keyOf: (schedule) => schedule.schedule_name,
    nameOf: (schedule) => schedule.schedule_name,
    refresh: () => refetch(),
  });

  const filteredData = (dataList ?? [])?.filter((item) =>
    item.schedule_name.toLowerCase().includes(searchName.toLowerCase()),
  );

  const columns: TableProps<{
    schedule_name: string;
    full_cron: string;
    inc_cron?: string;
    keep_local?: number;
    keep_remote?: number;
    on_failure?: 'SKIP' | 'RETRY';
    max_retries?: number;
  }>['columns'] = [
    {
      title: t('schedule:name'),
      key: 'schedule_name',
      dataIndex: 'schedule_name',
    },
    {
      title: t('schedule:full_cron'),
      key: 'full_cron',
      dataIndex: 'full_cron',
    },
    {
      title: t('schedule:inc_cron'),
      key: 'inc_cron',
      dataIndex: 'inc_cron',
    },
    {
      title: t('schedule:keep_local'),
      key: 'keep_local',
      dataIndex: 'keep_local',
      render: (text) => {
        return text ?? 'All';
      },
    },
    {
      title: t('schedule:keep_remote'),
      key: 'keep_remote',
      dataIndex: 'keep_remote',
      render: (text) => {
        return text ?? 'All';
      },
    },
    {
      title: t('schedule:on_failure'),
      key: 'on_failure',
      dataIndex: 'on_failure',
    },
    {
      title: () => <ActionColumnTitle />,
      key: 'action',
      width: 150,
      fixed: 'right',
      align: 'center',
      render: (record) => {
        return (
          <Space size="small">
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'edit',
                    label: t('common:edit'),
                    onClick: () => setEditing({ schedule: record, open: true }),
                  },
                  {
                    key: 'delete',
                    danger: true,
                    label: (
                      <Popconfirm
                        title={t('schedule:delete_schedule', { name: record.schedule_name })}
                        onConfirm={() => del.run([record])}
                      >
                        {t('common:delete')}
                      </Popconfirm>
                    ),
                  },
                ],
              }}
            >
              <MoreOutlined className="cursor-pointer text-[16px]" />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <SearchForm>
        <Form form={form} layout="inline" className="flex items-center">
          <Form.Item name="name" label={t('common:name')}>
            <Input placeholder={t('common:name')} onChange={(e) => setSearchName(e.target.value)} allowClear />
          </Form.Item>

          <Form.Item className="mr-0 ml-auto">
            <ScheduleModal refetch={refetch} />
          </Form.Item>
        </Form>
      </SearchForm>

      <br />

      <Table
        rowKey="schedule_name"
        columns={columns}
        dataSource={filteredData ?? []}
        pagination={{
          total: filteredData?.length ?? 0,
          showSizeChanger: true,
          showTotal: (total) => t('common:total_items', { total }),
        }}
        loading={isPending}
        rowClassName={(record) => (del.isDeleting(record.schedule_name) ? deletingRowClass : '')}
      />

      {editing && (
        <ScheduleModal
          key={editing.schedule.schedule_name}
          refetch={refetch}
          schedule={editing.schedule}
          open={editing.open}
          onOpenChange={(open) => setEditing((current) => current && { ...current, open })}
        />
      )}
    </>
  );
};
