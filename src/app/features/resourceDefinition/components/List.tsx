// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useRef, useState } from 'react';
import { Form, Space, Table, Dropdown } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import { RegexFilterHint } from '@app/components/RegexFilterHint';
import type { TableProps } from '@app/components/ui';
import { Button } from '@app/components/Button';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { MoreOutlined } from '@ant-design/icons';

import PropertyForm, { PropertyFormRef } from '@app/components/PropertyForm';
import {
  getResourceDefinition,
  getResourceDefinitionCount,
  deleteResourceDefinition,
  updateResourceDefinition,
} from '../api';
import { ResourceDefinition, ResourceDefinitionListQuery, UpdateResourceDefinitionRequestBody } from '../types';
import { SearchForm } from '@app/components/SearchForm';
import { SpawnForm } from './SpawnForm';
import { ResizeVolumeModal } from './ResizeVolumeModal';
import { uniqId } from '@app/utils/stringUtils';
import { omit } from '@app/utils/object';
import { useTranslation } from 'react-i18next';
import { Popconfirm } from '@app/components/Popconfirm';
import { useDeleteAction, deletingRowClass } from '@app/hooks/useDeleteAction';
import { labelRowCheckbox } from '@app/utils/rowSelection';
import { useInvalidateResourcesView } from '@app/features/resource/hooks/useResourcesView';

export const List = () => {
  const [current, setCurrent] = useState<ResourceDefinition>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  // PropertyForm opens through its ref; the old openStatus prop never existed on it.
  const propertyFormRef = useRef<PropertyFormRef>(null);
  const [resizeModalOpen, setResizeModalOpen] = useState(false);
  const [initialProps, setInitialProps] = useState<Record<string, unknown>>();
  const navigate = useNavigate();
  const location = useLocation();
  const [form] = Form.useForm();
  const { t } = useTranslation(['common', 'resource_definitions']);

  const [query, setQuery] = useState<ResourceDefinitionListQuery>(() => {
    const query = new URLSearchParams(location.search);
    const resource_definitions = query.get('resource_definitions')?.split(',');

    if (resource_definitions) {
      form.setFieldValue('name', resource_definitions);
    }

    return {
      limit: 10,
      offset: 0,
      resource_definitions,
    };
  });

  const { data: resourceDefinition, refetch } = useQuery({
    queryKey: ['getResourceDefinition', query],
    queryFn: () => getResourceDefinition(query),
  });

  const { data: stats } = useQuery({
    queryKey: ['getResourceDefinitionCount'],
    queryFn: () => getResourceDefinitionCount(),
  });

  const handleSearch = () => {
    const values = form.getFieldsValue();

    const newQuery: ResourceDefinitionListQuery = { ...query };

    if (values.name) {
      newQuery.resource_definitions = [values.name];

      const query = new URLSearchParams({
        resource_definitions: values.name,
      });

      const new_url = `${location.pathname}?${query.toString()}`;

      navigate(new_url);
    }

    setQuery(newQuery);
  };

  const handleReset = () => {
    form.resetFields();
    setQuery({});
    navigate('/storage-configuration/resource-definitions');
  };

  const onSelectChange = (newSelectedRowKeys: React.Key[]) => {
    setSelectedRowKeys(newSelectedRowKeys);
  };

  const rowSelection = {
    selectedRowKeys,
    onChange: onSelectChange,
    getCheckboxProps: labelRowCheckbox((rd: ResourceDefinition) => rd.name),
  };

  const invalidateResourcesView = useInvalidateResourcesView();

  const del = useDeleteAction<ResourceDefinition>({
    remove: (rd) => deleteResourceDefinition(rd.name ?? ''),
    keyOf: (rd) => rd.uuid ?? rd.name ?? '',
    nameOf: (rd) => rd.name ?? '',
    // Runs once every delete finished, failed ones included: a bulk delete
    // with some failures has still removed resources with the others.
    refresh: () => {
      invalidateResourcesView();
      return refetch();
    },
  });

  const updateMutation = useMutation({
    mutationKey: ['updateResourceDefinition'],
    mutationFn: (data: UpdateResourceDefinitionRequestBody) => updateResourceDefinition(current?.name ?? '', data),
    onSuccess: () => {
      refetch();
    },
  });

  const hasSelected = selectedRowKeys.length > 0;

  const handleDeleteBulk = async () => {
    const selected = (resourceDefinition?.data ?? []).filter(
      (rd) => rd.name && selectedRowKeys.includes(rd.uuid ?? ''),
    );
    await del.run(selected);
    setSelectedRowKeys([]);
  };

  const edit = (resourceDefinitionName?: string) => {
    navigate(`/storage-configuration/resource-definitions/${resourceDefinitionName}/edit`);
  };

  const columns: TableProps<ResourceDefinition>['columns'] = [
    {
      title: t('resource_definition:name'),
      key: 'name',
      dataIndex: 'name',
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
      title: t('resource_definition:resource_group_name'),
      key: 'resource_group_name',
      dataIndex: 'resource_group_name',
      sorter: (a, b) => {
        return (a?.resource_group_name ?? '').localeCompare(b?.resource_group_name ?? '');
      },
      showSorterTooltip: false,
      render: (resource_group_name) => {
        return (
          <Button
            type="link"
            onClick={() => {
              navigate(`/storage-configuration/resource-groups?resource_groups=${resource_group_name}`);
            }}
          >
            {resource_group_name}
          </Button>
        );
      },
    },
    {
      title: t('common:port'),
      key: 'Port',
      dataIndex: 'layer_data',
      render: (layer_data) => {
        const port = layer_data?.[0]?.data?.port || '';
        return <span>{port}</span>;
      },
    },
    {
      title: t('common:state'),
      key: 'state',
      render: (_, rd) => {
        const state = rd.flags?.find((flag) => flag === 'DELETE') != null ? 'DELETING' : 'OK';
        return <Tag tone={state === 'DELETING' ? 'danger' : 'success'}>{state}</Tag>;
      },
    },
    {
      title: t('common:action'),
      key: 'action',
      width: 150,
      fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <SpawnForm resource={record.name} />

          <Popconfirm
            key="delete"
            title={t('resource:delete_resource_definition')}
            description={t('resource_definition:are_you_sure_delete_resource_definition', { name: record.name })}
            onConfirm={() => del.run([record])}
          >
            <Button danger>{t('common:delete')}</Button>
          </Popconfirm>

          <Dropdown
            menu={{
              items: [
                {
                  key: 'edit',
                  label: t('common:edit'),
                  onClick: () => {
                    edit(record.name);
                  },
                },
                {
                  key: 'resize',
                  label: t('common:resize'),
                  onClick: () => {
                    setCurrent(record);
                    setResizeModalOpen(true);
                  },
                },
                {
                  key: 'property',
                  label: t('common:property'),
                  onClick: () => {
                    setCurrent(record);

                    const currentData = omit(
                      record.props ?? {},
                      'DrbdPrimarySetOn',
                      'NVMe/TRType',
                      'DrbdOptions/auto-verify-alg',
                    );
                    setInitialProps(currentData);
                    propertyFormRef.current?.openModal();
                  },
                },
              ],
            }}
          >
            <Button type="text" icon={<MoreOutlined />} />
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
          <Form.Item name="name" label={t('resource_definition:name')}>
            <Input placeholder={t('common:resource_definition_name')} suffix={<RegexFilterHint />} />
          </Form.Item>

          <Form.Item>
            <Space size="small">
              <Button type="secondary" onClick={handleReset}>
                {t('common:reset')}
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  handleSearch();
                }}
              >
                {t('common:search')}
              </Button>
              {hasSelected && (
                <Popconfirm
                  key="delete"
                  title={t('resource_definition:delete_resource_definition')}
                  description={t('resource_definition:are_you_sure_delete_selected_resource')}
                  onConfirm={handleDeleteBulk}
                >
                  <Button danger loading={del.busy}>
                    {t('common:delete')}
                  </Button>
                </Popconfirm>
              )}
            </Space>
          </Form.Item>
        </Form>

        <Button type="primary" onClick={() => navigate('/storage-configuration/resource-definitions/create')}>
          + {t('common:create')}
        </Button>
      </SearchForm>

      <br />

      <Table
        columns={columns}
        dataSource={resourceDefinition?.data ?? []}
        rowSelection={rowSelection}
        rowKey={(item) => item?.uuid ?? uniqId()}
        rowClassName={(item) => (del.isDeleting(item.uuid ?? item.name ?? '') ? deletingRowClass : '')}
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
      />

      <PropertyForm
        ref={propertyFormRef}
        initialVal={initialProps}
        type="resource-definition"
        handleSubmit={(data) => updateMutation.mutate(data)}
      />
      <ResizeVolumeModal
        open={resizeModalOpen}
        onClose={() => setResizeModalOpen(false)}
        resourceName={current?.name ?? ''}
        onSuccess={() => {
          refetch();
        }}
      />
    </>
  );
};
