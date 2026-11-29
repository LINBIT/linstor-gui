// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Form } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { Button } from '@app/components/Button';
import { FormSkeleton } from '@app/components/FormSkeleton';
import { useNavigate, useParams } from 'react-router-dom';

import {
  ProviderKind,
  getStoragePoolByNode,
  updateStoragePool,
  UpdateStoragePoolRequestBody,
} from '@app/features/storagePool';
import { getNetworksByNode, useNodes } from '@app/features/node';
import { fullySuccess } from '@app/features/requests';

type FormType = {
  pool_name: string;
  network: string;
  node: string;
  provider_kind: ProviderKind;
  storage_driver_name: string;
};

const EditForm = () => {
  const { t } = useTranslation();
  const nodes = useNodes();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<FormType>();
  const provider_kind = Form.useWatch('provider_kind', form);

  const { node, storagePool } = useParams() as { node: string; storagePool: string };

  const backToStoragePoolList = () => {
    queryClient.refetchQueries({
      queryKey: ['getStoragePool'],
    });
    navigate('/inventory/storage-pools');
  };

  const { data: nodePools, isPending: poolsPending } = useQuery({
    queryKey: ['getStoragePoolByNode', node],
    queryFn: () => getStoragePoolByNode(node),
  });

  // Fill the form once the node's pools arrive (react-query 5 has no onSuccess on queries).
  useEffect(() => {
    if (!nodePools) return;
    const currentStoragePool = nodePools.data?.find((e) => e.storage_pool_name === storagePool);
    form.setFieldsValue({
      pool_name: currentStoragePool?.storage_pool_name,
      node: currentStoragePool?.node_name,
      provider_kind: currentStoragePool?.provider_kind,
      storage_driver_name: currentStoragePool?.props?.['StorDriver/StorPoolName'],
      network: currentStoragePool?.props?.PrefNic,
    });
  }, [nodePools, storagePool, form]);

  const updateStoragePoolMutation = useMutation({
    mutationFn: (data: UpdateStoragePoolRequestBody) => updateStoragePool({ node, storagepool: storagePool }, data),
  });

  const { data: networkData } = useQuery({
    queryKey: ['getNetworksByNode', node],
    queryFn: () => getNetworksByNode(node),
  });

  // should be DISKLESS, LVM, LVM_THIN, ZFS, ZFS_THIN, OPENFLEX_TARGET, FILE, FILE_THIN, SPDK, EBS_TARGET, EBS_INIT
  // but for now, we only support LVM and LVM_THIN
  const typeList = [
    { label: 'DISKLESS', value: 'DISKLESS' },
    { label: 'LVM', value: 'LVM' },
    { label: 'LVM_THIN', value: 'LVM_THIN' },
    { label: 'ZFS', value: 'ZFS' },
    { label: 'ZFS_THIN', value: 'ZFS_THIN' },
    { label: 'FILE', value: 'FILE' },
    { label: 'FILE_THIN', value: 'FILE_THIN' },
    { label: 'SPDK', value: 'SPDK' },
    { label: 'REMOTE_SPDK', value: 'REMOTE_SPDK' },
    { label: 'EBS_TARGET', value: 'EBS_TARGET' },
    { label: 'EBS_INIT', value: 'EBS_INIT' },
    { label: 'STORAGE_SPACES', value: 'STORAGE_SPACES' },
    { label: 'STORAGE_SPACES_THIN', value: 'STORAGE_SPACES_THIN' },
  ];

  const onFinish = (values: FormType) => {
    updateStoragePoolMutation.mutate(
      {
        delete_namespaces: [],
        delete_props: [],
        override_props: {
          PrefNic: values.network,
        },
      },
      {
        onSuccess: (data) => {
          if (fullySuccess(data.data)) {
            setTimeout(() => {
              navigate('/inventory/storage-pools');
            }, 1000);
          }
        },
      },
    );
  };

  // The form fills in from the pool once it is there; until then its shape.
  if (poolsPending) {
    return <FormSkeleton fields={5} className="max-w-[600px]" />;
  }

  return (
    <Form className="max-w-[600px]" size="large" layout="vertical" form={form} onFinish={onFinish}>
      <Form.Item
        name="pool_name"
        label={t('storage_pool:storage_pool_name')}
        required
        rules={[
          { required: true, message: t('storage_pool:name_required') },
          {
            pattern: new RegExp('^(?!-)[a-zA-Z_][a-zA-Z0-9_-]{1,47}[-a-zA-Z0-9_]$'),
            message: t('storage_pool:name_invalid'),
          },
        ]}
      >
        <Input placeholder={t('storage_pool:please_input_storage_pool_name')} disabled />
      </Form.Item>

      <Form.Item
        label={t('common:nodes')}
        name="node"
        required
        rules={[{ required: true, message: t('common:nodes_required') }]}
      >
        <Select
          disabled
          allowClear
          placeholder={t('storage_pool:please_select')}
          options={nodes?.data?.map((e) => ({
            label: e.name,
            value: e.name,
          }))}
        />
      </Form.Item>

      <Form.Item label={t('storage_pool:network_preference')} name="network">
        <Select
          allowClear
          placeholder={t('storage_pool:please_select')}
          options={networkData?.data?.map((e) => ({
            label: e.name,
            value: e.name,
          }))}
        />
      </Form.Item>

      <Form.Item label={t('clusterSetup:node_type')} name="provider_kind" required>
        <Select
          options={typeList.map((e) => ({
            label: e.label,
            value: e.value,
          }))}
          disabled
        />
      </Form.Item>

      <Form.Item
        name="storage_driver_name"
        label={provider_kind === 'LVM' ? 'Volume Group' : 'Volume Group/Thin Pool'}
        required
      >
        <Input
          disabled
          placeholder={`Please input ${provider_kind === 'LVM_THIN' ? 'Volume Group/Thin Pool' : 'Volume Group'}`}
        />
      </Form.Item>

      <Form.Item>
        <Button type="primary" htmlType="submit" loading={updateStoragePoolMutation.isPending}>
          {t('common:submit')}
        </Button>

        <Button type="text" onClick={backToStoragePoolList} className="ml-[1em]">
          {t('common:cancel')}
        </Button>
      </Form.Item>
    </Form>
  );
};

export { EditForm };
