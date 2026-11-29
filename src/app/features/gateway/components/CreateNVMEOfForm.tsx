// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Form, Space, Alert } from '@app/components/ui';
import { Checkbox } from '@app/components/Checkbox';
import { InlineFormItem } from '@app/components/InlineFormItem';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { Button } from '@app/components/Button';
import { useNavigate } from 'react-router-dom';

import { notify } from '@app/utils/toast';
import { SizeInput } from '@app/components/SizeInput';
import { useResourceGroups } from '@app/features/resourceGroup';

import { createNVMEExport } from '../api';
import { useTranslation } from 'react-i18next';
import { variablesOnly } from '@app/utils/mutation';

type FormType = {
  name: string;
  resource_group: string;
  service_ip: string;
  export_path: string;
  file_system: string;
  size: number;
  gross_size?: boolean;
  allowed_ips: string[];
  nqn: string;
};

const CreateNVMEOfForm = () => {
  const { t } = useTranslation(['common', 'nvme']);
  const navigate = useNavigate();
  const [form] = Form.useForm<FormType>();
  const { data: resourceGroupsFromLinstor } = useResourceGroups({ excludeDefault: false });

  const [time, setTime] = useState('');
  const [domain, setDomain] = useState('');

  const backToList = () => {
    navigate('/gateway/nvme-of');
  };

  const createMutation = useMutation({
    mutationFn: variablesOnly(createNVMEExport),
    onSuccess: () => {
      notify('Create NVMe-oF Export successfully', {
        type: 'success',
      });
      setTimeout(() => {
        backToList();
      }, 300);
    },
    onError: (err: { code: string; message: string }) => {
      let message = 'Create NVMe-oF Export failed';
      if (err.message) {
        message = err.message;
      }
      notify(message, {
        type: 'error',
      });
    },
  });

  const onFinish = async (values: FormType) => {
    const nqn = 'nqn.' + time + '.' + domain + ':nvme:' + values.nqn;

    const volumes = [
      {
        number: 1,
        size_kib: values.size,
      },
    ];

    const currentExport = {
      nqn,
      service_ip: values.service_ip,
      resource_group: values.resource_group || 'DfltRscGrp',
      volumes,
      gross_size: values.gross_size || false,
    };

    createMutation.mutate(currentExport);
  };

  return (
    <Form<FormType>
      className="max-w-[800px]"
      size="large"
      layout="vertical"
      form={form}
      onFinish={onFinish}
      initialValues={{
        type: 'Satellite',
        resource_group: 'DfltRscGrp',
        gross_size: false,
      }}
    >
      <Alert title={t('nvme:creates_highly_available_nvme_target')} type="info" showIcon className="mb-6" />
      <Form.Item
        label={t('nvme:nqn')}
        name="nqn"
        required
        rules={[
          {
            required: true,
            message: t('nvme:nqn_required'),
          },
        ]}
        tooltip={t('nvme:nqn_tooltip')}
      >
        <Space.Compact size="large">
          <Space.Addon>nqn.</Space.Addon>
          <Input placeholder="yyyy-mm" onChange={(e) => setTime(e.target.value)} />
          <Space.Addon>.</Space.Addon>
          <Input placeholder="com.company" onChange={(e) => setDomain(e.target.value)} />
          <Space.Addon>:nvme:</Space.Addon>
          <Input placeholder="unique-name" />
        </Space.Compact>
      </Form.Item>
      <Form.Item
        label={t('nvme:resource_group')}
        name="resource_group"
        tooltip={t('common:gateway_resource_group_tooltip')}
      >
        <Select
          allowClear
          placeholder={t('iscsi:please_select_resource_group')}
          options={resourceGroupsFromLinstor?.map((e) => ({
            label: `${e.name}`,
            value: e.name,
          }))}
        />
      </Form.Item>

      <Form.Item
        label={t('nvme:service_ip')}
        name="service_ip"
        required
        rules={[
          {
            required: true,
            message: t('common:ip_required'),
          },
          {
            message: t('common:ip_cidr_invalid'),
            pattern: new RegExp(
              '^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)/(3[0-2]|[1-2]?[0-9])$',
            ),
          },
        ]}
        tooltip={t('nvme:service_ip_tooltip')}
      >
        <Input placeholder="192.168.1.1/24" />
      </Form.Item>

      <Form.Item name="size" label={t('common:size')} required>
        <SizeInput placeholder="10G" />
      </Form.Item>

      <InlineFormItem
        label={t('iscsi:gross_size')}
        name="gross_size"
        valuePropName="checked"
        tooltip={t('common:gross_size_tooltip')}
      >
        <Checkbox />
      </InlineFormItem>

      <Form.Item>
        <Button type="primary" htmlType="submit" loading={createMutation.isPending}>
          {t('common:submit')}
        </Button>

        <Button type="secondary" onClick={backToList} className="ml-[1em]">
          {t('common:cancel')}
        </Button>
      </Form.Item>
    </Form>
  );
};

export { CreateNVMEOfForm };
