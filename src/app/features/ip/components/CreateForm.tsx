// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useEffect, useState } from 'react';
import { logger } from '@app/utils/logger';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Form, Modal } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Button } from '@app/components/Button';
import { Checkbox } from '@app/components/Checkbox';
import { Radio } from '@app/components/Radio';

import { CreateNetWorkInterfaceRequestBody, createNetWorkInterface } from '@app/features/ip';
import { fullySuccess } from '@app/features/requests';
import { getNodes } from '@app/features/node/api';
import {
  clusterSatelliteEncryption,
  DEFAULT_SATELLITE_PORT,
  portForEncryption,
  type SatelliteEncryption,
} from '@app/features/node/satelliteConnection';
import { useTranslation } from 'react-i18next';

type FormType = {
  node: string;
  name: string;
  address: string;
  satellite_port: number;
  satellite_encryption_type: SatelliteEncryption;
  is_active?: boolean;
};

type FormProps = {
  editing?: boolean;
  node?: string;
  refetch: () => void;
};

const CreateForm = ({ editing, node, refetch }: FormProps) => {
  const [form] = Form.useForm<FormType>();
  const [open, setOpen] = useState(false);
  const { t } = useTranslation(['node_detail', 'common']);

  // A new interface connects the way the cluster's nodes do: on an SSL
  // cluster the satellites only listen with SSL.
  const { data: clusterNodes } = useQuery({
    queryKey: ['getNodes', undefined],
    queryFn: () => getNodes(undefined),
  });

  // Each time the dialog opens (it resets on close), unless already changed.
  useEffect(() => {
    if (!open || !clusterNodes || form.isFieldTouched('satellite_encryption_type')) {
      return;
    }
    const encryption = clusterSatelliteEncryption(clusterNodes.data);
    form.setFieldsValue({
      satellite_encryption_type: encryption,
      ...(form.isFieldTouched('satellite_port') ? {} : { satellite_port: DEFAULT_SATELLITE_PORT[encryption] }),
    });
  }, [open, clusterNodes, form]);

  // The port follows the connection type unless another port was typed.
  const onValuesChange = (changed: Partial<FormType>) => {
    const to = changed.satellite_encryption_type;
    if (to) {
      const from: SatelliteEncryption = to === 'SSL' ? 'PLAIN' : 'SSL';
      form.setFieldValue('satellite_port', portForEncryption(form.getFieldValue('satellite_port'), from, to));
    }
  };

  const createNetWorkInterfaceMutation = useMutation({
    mutationFn: (data: CreateNetWorkInterfaceRequestBody) => {
      return createNetWorkInterface(node ?? '', data);
    },
    onSuccess: (data) => {
      if (fullySuccess(data?.data)) {
        refetch();
        setOpen(false);
      }
    },
  });

  const onFinish = (values: FormType) => {
    const { is_active, ...rest } = values;
    // The checkbox hands back a boolean; the old `=== 'checked'` comparison
    // could never be true, so "Default IP" was silently ignored.
    createNetWorkInterfaceMutation.mutate({ ...rest, is_active: Boolean(is_active) });
  };

  return (
    <>
      <Button
        type="primary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('create_network_interface')}
      </Button>
      <Modal
        open={open}
        title={t('create_network_interface')}
        onCancel={() => {
          form.resetFields();
          setOpen(false);
        }}
        footer={[
          <Button
            key="cancel"
            onClick={() => {
              form.resetFields();
              setOpen(false);
            }}
          >
            {t('common:cancel')}
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={createNetWorkInterfaceMutation.isPending}
            onClick={() => {
              form
                .validateFields()
                .then((values) => {
                  form.resetFields();
                  onFinish(values);
                })
                .catch((info) => {
                  logger.debug('Validate Failed:', info);
                });
            }}
          >
            {t('common:submit')}
          </Button>,
        ]}
      >
        <Form<FormType>
          className="max-w-[600px]"
          size="large"
          layout="vertical"
          form={form}
          initialValues={{
            satellite_port: DEFAULT_SATELLITE_PORT.PLAIN,
            satellite_encryption_type: 'PLAIN',
            node,
          }}
          onFinish={onFinish}
          onValuesChange={onValuesChange}
        >
          <Form.Item label={t('alias')} name="name" required>
            <Input placeholder={t('please_input_alias')} disabled={editing} />
          </Form.Item>

          <Form.Item
            name="address"
            label={t('ip_address')}
            required
            rules={[
              {
                pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
                message: t('please_input_valid_ip_address'),
              },
            ]}
            tooltip={t('valid_ip_tooltip')}
          >
            <Input placeholder={t('please_input_ip_address')} />
          </Form.Item>

          <Form.Item
            name="satellite_port"
            label={t('tcp_port')}
            required
            tooltip={t('valid_port_tooltip')}
            rules={[
              { required: true, message: t('please_input_tcp_port') },
              {
                pattern: /^([1-9]|[1-9]\d{1,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d{2}|655[0-2]\d|6553[0-5])$/,
                message: t('please_input_valid_port'),
              },
            ]}
          >
            <Input placeholder={t('please_input_tcp_port')} type="number" />
          </Form.Item>

          <Form.Item label={t('encryption_type')} name="satellite_encryption_type" tooltip={t('encryption_tooltip')}>
            <Radio.Group>
              <Radio value="PLAIN">{t('plain')}</Radio>
              <Radio value="SSL">{t('ssl')}</Radio>
            </Radio.Group>
          </Form.Item>

          <Form.Item name="is_active" valuePropName="checked">
            <Checkbox>{t('default_ip')}</Checkbox>
          </Form.Item>

          {/* <Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={updateNetWorkInterfaceMutation.isLoading || createNetWorkInterfaceMutation.isLoading}
            >
              Submit
            </Button>

            <Button type="text" onClick={backToList}>
              Cancel
            </Button>
          </Form.Item> */}
        </Form>
      </Modal>
    </>
  );
};

export { CreateForm };
