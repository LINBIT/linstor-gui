// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useMemo, useRef, useState } from 'react';
import { Form, Space, Table, Dropdown, Tooltip } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import { RegexFilterHint } from '@app/components/RegexFilterHint';
import { Button } from '@app/components/Button';
import { Link } from '@app/components/Link';
import type { TableProps } from '@app/components/ui';
import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { MoreOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { UIMode } from '@app/features/settings/types';
import { useUIMode } from '@app/features/settings/useSettings';

import PropertyForm, { PropertyFormRef } from '@app/components/PropertyForm';
import { drbdOptions } from '@app/utils/properties/drbdOptions';
import {
  getResourceGroups,
  getResourceGroupCount,
  getResourceGroupVolumeGroups,
  deleteResourceGroup,
  updateResourceGroup,
} from '../api';
import { CreateResourceGroupRequestBody, ResourceGroupListQuery, UpdateResourceGroupRequestBody } from '../types';
import { SearchForm } from '@app/components/SearchForm';
import { SpawnForm } from './SpawnForm';
import { AddVolumeGroupForm } from './AddVolumeGroupForm';
import { uniqId } from '@app/utils/stringUtils';
import { Popconfirm } from '@app/components/Popconfirm';
import { useDeleteAction, deletingRowClass } from '@app/hooks/useDeleteAction';
import { labelRowCheckbox } from '@app/utils/rowSelection';
import { ActionColumnTitle } from '@app/components/ActionColumnTitle';

// The generated catalog is a union of dozens of shapes; only these fields are read here.
interface DrbdOptionInfo {
  name: string;
  key: string;
  type: string;
  drbd_res_file_section: string;
  default?: unknown;
  values?: Array<string | number>;
  min?: unknown;
  max?: unknown;
  unit?: unknown;
}

const drbdOptionsByKey = Object.fromEntries(
  Object.entries(drbdOptions.properties).map(([name, opt]) => [opt.key, { name, ...opt }]),
) as Record<string, DrbdOptionInfo>;

function getDrbdOptionTooltip(propKey: string): string | undefined {
  const opt = drbdOptionsByKey[propKey];
  if (!opt) return undefined;

  const parts: string[] = [`DRBD option "${opt.name}" (${opt.drbd_res_file_section})`];

  if (opt.type === 'boolean') {
    parts.push(`Type: boolean, Default: ${opt.default !== undefined ? String(opt.default) : 'N/A'}`);
  } else if (opt.type === 'symbol' || opt.type === 'numeric-or-symbol') {
    parts.push(`Possible values: ${opt.values?.join(', ')}`);
  } else if (opt.type === 'range') {
    const range = `Range: ${opt.min} ~ ${opt.max}`;
    const unit = opt.unit ? `, Unit: ${opt.unit}` : '';
    const def = opt.default !== undefined ? `, Default: ${opt.default}` : '';
    parts.push(`${range}${unit}${def}`);
  }

  return parts.join('\n');
}

export const List = () => {
  const { t } = useTranslation(['resource_group', 'common']);
  const [current, setCurrent] = useState<CreateResourceGroupRequestBody>();
  const [currentProps, setCurrentProps] = useState<Record<string, unknown> | undefined>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  // The row whose Spawn or Add Volume Group dialog is up. The menu entry opens
  // it, so the whole menu row is the click target; the dialog lives here, out of
  // the menu, and stays mounted while it closes.
  const [rowDialog, setRowDialog] = useState<{ kind: 'spawn' | 'add-volume-group'; name: string; open: boolean }>();
  const setRowDialogOpen = (open: boolean) => setRowDialog((dialog) => dialog && { ...dialog, open });

  const propertyFormRef = useRef<PropertyFormRef>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const [form] = Form.useForm();

  const mode = useUIMode();

  const [query, setQuery] = useState<ResourceGroupListQuery>(() => {
    const query = new URLSearchParams(location.search);
    const resource_groups = query.get('resource_groups')?.split(',');

    if (resource_groups) {
      form.setFieldValue('name', resource_groups);
    }

    return {
      limit: 10,
      offset: 0,
      resource_groups,
    };
  });

  const {
    data: resourceGroups,
    refetch,
    isPending,
  } = useQuery({
    queryKey: ['getResourceGroups', query],
    queryFn: () => getResourceGroups(query),
  });

  // Volume numbers (VlmNrs) aren't part of the resource-group list response, so
  // fetch each group's volume groups and map them by resource-group name.
  const resourceGroupNames = (resourceGroups?.data ?? []).map((rg) => rg.name).filter((n): n is string => !!n);
  const volumeGroupQueries = useQueries({
    queries: resourceGroupNames.map((name) => ({
      queryKey: ['getResourceGroupVolumeGroups', name],
      queryFn: () => getResourceGroupVolumeGroups(name),
      staleTime: 60_000,
    })),
  });
  const volumeNumbersByGroup = useMemo(() => {
    const map: Record<string, number[]> = {};
    resourceGroupNames.forEach((name, i) => {
      const vgs = (volumeGroupQueries[i]?.data?.data ?? []) as { volume_number?: number }[];
      map[name] = vgs
        .map((v) => v.volume_number)
        .filter((n): n is number => typeof n === 'number')
        .sort((a, b) => a - b);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceGroupNames.join(','), volumeGroupQueries.map((q) => q.dataUpdatedAt).join(',')]);

  const { data: stats, isPending: isStatsLoading } = useQuery({
    queryKey: ['getResourceGroupCount'],
    queryFn: () => getResourceGroupCount(),
  });

  const handleSearch = () => {
    const values = form.getFieldsValue();

    const newQuery: ResourceGroupListQuery = { ...query };

    if (values.name) {
      newQuery.resource_groups = [values.name];

      const query = new URLSearchParams({
        resource_groups: values.name,
      });

      const new_url = `${location.pathname}?${query.toString()}`;

      navigate(new_url);
    }

    setQuery(newQuery);
  };

  const handleReset = () => {
    form.resetFields();
    setQuery({});
    navigate(
      mode === UIMode.HCI ? '/hci/storage-configuration/resource-groups' : '/storage-configuration/resource-groups',
    );
  };

  const onSelectChange = (newSelectedRowKeys: React.Key[]) => {
    setSelectedRowKeys(newSelectedRowKeys);
  };

  const rowSelection = {
    selectedRowKeys,
    onChange: onSelectChange,
    getCheckboxProps: labelRowCheckbox((rg: CreateResourceGroupRequestBody) => rg.name),
  };

  const del = useDeleteAction<CreateResourceGroupRequestBody>({
    remove: (rg) => deleteResourceGroup(rg.name ?? ''),
    keyOf: (rg) => rg.name ?? '',
    nameOf: (rg) => rg.name ?? '',
    refresh: () => refetch(),
  });

  const updateMutation = useMutation({
    mutationKey: ['updateResourceGroup'],
    mutationFn: (data: UpdateResourceGroupRequestBody) => updateResourceGroup(current?.name ?? '', data),
    onSuccess: () => {
      refetch();
    },
  });

  const hasSelected = selectedRowKeys.length > 0;

  const handleDeleteBulk = async () => {
    const selected = (resourceGroups?.data ?? []).filter((rg) => rg.name && selectedRowKeys.includes(rg.name));
    await del.run(selected);
    setSelectedRowKeys([]);
  };

  const edit = (resource_group?: string) => {
    navigate(
      mode === UIMode.HCI
        ? `/hci/storage-configuration/resource-groups/${resource_group}/edit`
        : `/storage-configuration/resource-groups/${resource_group}/edit`,
    );
  };

  const columns: TableProps<CreateResourceGroupRequestBody>['columns'] = [
    {
      title: <span className="whitespace-nowrap">{t('resource_group:name')}</span>,
      key: 'name',
      dataIndex: 'name',
      width: 200,
      sorter: (a, b) => {
        if (a.name && b.name) {
          return a.name.localeCompare(b.name);
        } else {
          return 0;
        }
      },
      showSorterTooltip: false,
    },
    {
      title: <span className="whitespace-nowrap">{t('resource_group:place_count')}</span>,
      key: 'place_count',
      width: 120,
      align: 'center',
      render: (_, item) => {
        return item?.select_filter?.place_count;
      },
      showSorterTooltip: false,
    },
    {
      title: t('resource_group:auto_select_filter'),
      key: 'auto_select_filter',
      width: 200,
      render: (_, item) => {
        const filter = item?.select_filter;
        if (!filter) return null;

        // Filter out place_count and storage pool related fields
        const filteredEntries = Object.entries(filter).filter(([key, value]) => {
          return (
            key !== 'place_count' &&
            key !== 'storage_pool' &&
            value != null &&
            value !== '' &&
            !(Array.isArray(value) && value.length === 0)
          );
        });

        if (filteredEntries.length === 0) return null;

        const filterTexts = filteredEntries.map(([key, value], index) => {
          // Truncate key name if too long
          const displayKey = key;

          if (key === 'storage_pool_list' && Array.isArray(value) && value.length > 0) {
            // One storage_pools param per pool: the controller does not split a
            // comma-joined value, so "a,b" matched no pool and the link opened
            // an empty list.
            const storagePoolsParam = new URLSearchParams(value.map((pool) => ['storage_pools', String(pool)]));
            const url =
              mode === UIMode.HCI
                ? `/hci/inventory/storage-pools?${storagePoolsParam}`
                : `/inventory/storage-pools?${storagePoolsParam}`;

            return (
              <div key={index}>
                {displayKey}: <Link to={url}>{value.join(', ')}</Link>
              </div>
            );
          }

          let displayValue: string;
          if (Array.isArray(value)) {
            displayValue = value.join(', ');
          } else if (typeof value === 'object') {
            displayValue = JSON.stringify(value);
          } else {
            displayValue = String(value);
          }

          return (
            <div key={index}>
              {displayKey}: {displayValue}
            </div>
          );
        });

        const fullText = filteredEntries
          .map(([key, value]) => {
            if (Array.isArray(value)) {
              return `${key}: ${value.join(', ')}`;
            } else if (typeof value === 'object') {
              return `${key}: ${JSON.stringify(value)}`;
            } else {
              return `${key}: ${value}`;
            }
          })
          .join('\n');

        return (
          <Tooltip title={fullText} placement="top">
            <div>{filterTexts}</div>
          </Tooltip>
        );
      },
    },
    {
      title: t('resource_group:volume_numbers', 'Volume Numbers'),
      key: 'volume_numbers',
      render: (_, item) => {
        const nums = volumeNumbersByGroup[item.name || ''] ?? [];
        return <span>{nums.length ? nums.join(', ') : '-'}</span>;
      },
    },
    {
      title: t('resource_group:properties'),
      key: 'properties',
      render: (_, item) => {
        const props = item?.props;
        if (!props || Object.keys(props).length === 0) return null;

        const propEntries = Object.entries(props).filter(([, value]) => {
          return value != null && value !== '';
        });

        if (propEntries.length === 0) return null;

        return (
          <div className="flex flex-col items-start gap-1">
            {propEntries.map(([key, value], index) => {
              let displayValue: string;
              if (Array.isArray(value)) {
                displayValue = value.join(', ');
              } else if (typeof value === 'object') {
                displayValue = JSON.stringify(value);
              } else {
                displayValue = String(value);
              }

              const description = getDrbdOptionTooltip(key);
              const tooltipContent = description
                ? `${key}: ${displayValue}\n\n${description}`
                : `${key}: ${displayValue}`;

              return (
                <Tooltip
                  key={index}
                  title={<span className="whitespace-pre-line">{tooltipContent}</span>}
                  placement="top"
                >
                  <Tag className="m-0 cursor-default">
                    {key}: {displayValue}
                  </Tag>
                </Tooltip>
              );
            })}
          </div>
        );
      },
    },
    {
      title: () => <ActionColumnTitle />,
      key: 'action',
      width: 20,
      fixed: 'right',
      align: 'center',
      render: (_, record) => (
        <Space size="small">
          <Dropdown
            menu={{
              items: [
                {
                  key: 'spawn',
                  label: t('common:spawn'),
                  onClick: () => setRowDialog({ kind: 'spawn', name: record.name ?? '', open: true }),
                },
                {
                  key: 'add-volume-group',
                  label: t('common:add_volume_group'),
                  onClick: () => setRowDialog({ kind: 'add-volume-group', name: record.name ?? '', open: true }),
                },
                {
                  key: 'edit',
                  label: t('common:edit'),
                  onClick: () => {
                    edit(record.name);
                  },
                },
                {
                  key: 'property',
                  label: t('common:property'),
                  onClick: () => {
                    setCurrent(record);
                    setCurrentProps(record.props);
                    setTimeout(() => {
                      propertyFormRef.current?.openModal();
                    }, 0);
                  },
                },
                {
                  key: 'delete',
                  danger: true,
                  label: (
                    <Popconfirm
                      key="delete"
                      title={t('resource_group:delete_resource_group')}
                      description={t('resource_group:are_you_sure_delete_resource_group', { name: record.name })}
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
      ),
    },
  ];

  return (
    <>
      <SearchForm>
        <Form
          form={form}
          name="storage_pool_search"
          layout="inline"
          initialValues={{
            show_default: true,
          }}
        >
          <Form.Item name="name" label={t('resource_group:name')}>
            <Input placeholder={t('common:name')} suffix={<RegexFilterHint />} />
          </Form.Item>

          <Form.Item>
            <Space size="small">
              <Button
                type="primary"
                onClick={() => {
                  handleSearch();
                }}
              >
                {t('common:search')}
              </Button>
              <Button type="secondary" onClick={handleReset}>
                {t('common:reset')}
              </Button>
              <Popconfirm
                key="delete"
                title={t('resource_group:delete_selected_resource_groups')}
                description={t('resource_group:are_you_sure_delete_selected_resource')}
                onConfirm={handleDeleteBulk}
              >
                <Button danger disabled={!hasSelected} loading={del.busy}>
                  {t('common:delete')}
                </Button>
              </Popconfirm>
            </Space>
          </Form.Item>
        </Form>

        <Link
          type="primary"
          to={
            mode === UIMode.HCI
              ? '/hci/storage-configuration/resource-groups/create'
              : '/storage-configuration/resource-groups/create'
          }
        >
          + {t('common:create')}
        </Link>
      </SearchForm>

      <br />

      <Table
        columns={columns}
        dataSource={resourceGroups?.data ?? []}
        rowSelection={rowSelection}
        rowKey={(item) => item?.name ?? uniqId()}
        rowClassName={(item) => (del.isDeleting(item.name ?? '') ? deletingRowClass : '')}
        pagination={{
          total: stats?.data?.count ?? 0,
          showSizeChanger: true,
          showTotal: (total) => t('common:total_items', { total }),
          // offset counts items, not pages; same shape as the node and storage
          // pool lists.
          current: Math.floor((query?.offset ?? 0) / (query?.limit ?? 10)) + 1,
          pageSize: query?.limit,
          onChange(page, pageSize) {
            setQuery({
              ...query,
              limit: pageSize,
              offset: (page - 1) * pageSize,
            });
          },
        }}
        loading={isPending || isStatsLoading}
      />

      {rowDialog?.kind === 'spawn' && (
        <SpawnForm
          key={rowDialog.name}
          resource_group={rowDialog.name}
          open={rowDialog.open}
          onOpenChange={setRowDialogOpen}
        />
      )}
      {rowDialog?.kind === 'add-volume-group' && (
        <AddVolumeGroupForm
          key={rowDialog.name}
          resource_group={rowDialog.name}
          open={rowDialog.open}
          onOpenChange={setRowDialogOpen}
          refetch={refetch}
        />
      )}

      <PropertyForm
        ref={propertyFormRef}
        initialVal={currentProps}
        type="resource-definition"
        handleSubmit={(data) => updateMutation.mutate(data)}
      />
    </>
  );
};
