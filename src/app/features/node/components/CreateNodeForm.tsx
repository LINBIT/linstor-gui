// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Form } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { Radio } from '@app/components/Radio';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import Button from '@app/components/Button';
import { FormSkeleton } from '@app/components/FormSkeleton';

import {
  createNode,
  getNodes,
  NodeCreateRequestBody,
  NodeType,
  updateNetwork,
  UpdateNetInterfaceRequestBody,
  updateNode,
  UpdateNodeRequestBody,
} from '@app/features/node';
import { capitalize } from '@app/utils/stringUtils';
import { fullySuccess, unwrap } from '@app/features/requests';
import {
  clusterSatelliteEncryption,
  DEFAULT_SATELLITE_PORT,
  portForEncryption,
  type SatelliteEncryption,
} from '../satelliteConnection';

type FormType = {
  name: string;
  address: string;
  satellite_port: number;
  satellite_encryption_type: SatelliteEncryption;
  type: NodeType;
};

type CreateNodeFormProps = {
  editing?: boolean;
};

const CreateNodeForm = ({ editing }: CreateNodeFormProps) => {
  const navigate = useNavigate();
  const [form] = Form.useForm<FormType>();
  const [defaultNetwork, setDefaultNetwork] = React.useState<UpdateNetInterfaceRequestBody>();

  const { t } = useTranslation(['node', 'common', 'node_detail']);

  const backToList = () => {
    navigate(-1);
  };

  const { node } = useParams() as { node: string };

  const { data: nodeDetail, isLoading: nodeLoading } = useQuery({
    queryKey: ['getNodeDetailByName', node],
    queryFn: () => getNodes({ nodes: [node] }),
    enabled: !!node && editing,
  });

  // Fill the form whenever the node arrives (react-query 5 has no onSuccess on queries).
  // The fields show the interface the controller connects through, the one
  // the update changes.
  useEffect(() => {
    const currentNode = nodeDetail?.data?.[0];

    if (currentNode) {
      const active = currentNode.net_interfaces?.find((e) => e.is_active) ?? currentNode.net_interfaces?.[0];
      const initialData = {
        name: currentNode?.name,
        address: active?.address,
        satellite_port: active?.satellite_port,
        satellite_encryption_type: active?.satellite_encryption_type ?? 'PLAIN',
        type: capitalize(currentNode?.type) as NodeType,
      };

      setDefaultNetwork(active);
      form.setFieldsValue(initialData);
    }
  }, [nodeDetail, form]);

  // A new node connects the way the cluster's nodes do: on an SSL cluster its
  // satellite only listens with SSL. Loaded alongside, the form opens at once.
  const { data: clusterNodes } = useQuery({
    queryKey: ['getNodes', undefined],
    queryFn: () => getNodes(undefined),
    enabled: !editing,
  });

  useEffect(() => {
    if (editing || !clusterNodes || form.isFieldTouched('satellite_encryption_type')) {
      return;
    }
    const encryption = clusterSatelliteEncryption(clusterNodes.data);
    form.setFieldsValue({
      satellite_encryption_type: encryption,
      ...(form.isFieldTouched('satellite_port') ? {} : { satellite_port: DEFAULT_SATELLITE_PORT[encryption] }),
    });
  }, [clusterNodes, editing, form]);

  // The port follows the connection type unless another port was typed.
  const onValuesChange = (changed: Partial<FormType>) => {
    const to = changed.satellite_encryption_type;
    if (to) {
      const from: SatelliteEncryption = to === 'SSL' ? 'PLAIN' : 'SSL';
      form.setFieldValue('satellite_port', portForEncryption(form.getFieldValue('satellite_port'), from, to));
    }
  };

  const updateNodeNetworkMutation = useMutation({
    mutationFn: (data: { node: string; netinterface: string; body: UpdateNetInterfaceRequestBody }) =>
      updateNetwork(data),
  });

  const updateNodeMutation = useMutation({
    mutationFn: (data: { node: string; body: UpdateNodeRequestBody }) => updateNode(data),
  });

  // unwrap: a node the controller refuses (its name taken, say) rejects, so
  // the form stays with what was typed instead of going back to the list.
  const createNodeMutation = useMutation({
    mutationFn: (data: NodeCreateRequestBody) => unwrap(createNode(data)),
    onSuccess: () => {
      backToList();
    },
  });

  const onFinish = async (values: FormType) => {
    if (editing) {
      const data = {
        node,
        netinterface: defaultNetwork?.name as string,
        body: {
          ...defaultNetwork,
          name: defaultNetwork?.name as string,
          address: values.address,
          satellite_port: values.satellite_port,
          satellite_encryption_type: values.satellite_encryption_type,
        },
      };

      const [updateNodeNetworkMutationRes, updateNodeMutationRes] = await Promise.all([
        updateNodeNetworkMutation.mutateAsync(data),
        updateNodeMutation.mutateAsync({ node, body: { node_type: values.type } }),
      ]);

      // `a && b` on two arrays yields b, so the old single call only ever
      // checked the node update: a rejected interface update went unnoticed
      // and the user was sent back as if it had worked.
      if (fullySuccess(updateNodeNetworkMutationRes.data) && fullySuccess(updateNodeMutationRes.data)) {
        navigate(-1);
      }

      return;
    }

    const data = {
      name: values.name,
      type: values.type,
      net_interfaces: [
        {
          name: 'default',
          address: values.address,
          satellite_port: values.satellite_port,
          satellite_encryption_type: values.satellite_encryption_type,
          is_active: true,
        },
      ],
    };

    createNodeMutation.mutate(data as NodeCreateRequestBody);
  };

  // The form fills in from the node once it is there; until then its shape.
  if (editing && nodeLoading) {
    return <FormSkeleton fields={5} className="max-w-[500px]" />;
  }

  return (
    <Form<FormType>
      className="max-w-[500px]"
      size="large"
      layout="vertical"
      form={form}
      onFinish={onFinish}
      onValuesChange={onValuesChange}
      initialValues={{
        satellite_port: DEFAULT_SATELLITE_PORT.PLAIN,
        satellite_encryption_type: 'PLAIN',
        type: 'Satellite',
      }}
    >
      <Form.Item
        label={t('node:node_name')}
        name="name"
        required
        rules={[
          {
            required: true,
            message: t('node:name_required'),
          },
        ]}
      >
        <Input placeholder={t('node:please_input_node_name')} disabled={editing} />
      </Form.Item>

      <Form.Item
        label={t('node:node_type')}
        name="type"
        required
        rules={[{ required: true, message: t('node:please_select_node_type') }]}
      >
        <Select
          allowClear
          placeholder={t('node:please_select_node_type')}
          options={['Controller', 'Satellite', 'Combined', 'Auxiliary', 'Openflex_Target']?.map((e) => ({
            label: e,
            value: e,
          }))}
        />
      </Form.Item>

      <Form.Item
        name="address"
        label={t('node:default_ip')}
        required
        rules={[
          {
            required: true,
            message: t('common:ip_required'),
          },
          {
            pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
            message: t('common:ip_invalid'),
          },
        ]}
        tooltip={t('node:ip_tooltip')}
      >
        <Input placeholder={t('node_detail:please_input_ip_address')} />
      </Form.Item>

      <Form.Item name="satellite_encryption_type" label={t('node_detail:encryption_type')}>
        <Radio.Group>
          <Radio value="PLAIN">{t('node_detail:plain')}</Radio>
          <Radio value="SSL">{t('node_detail:ssl')}</Radio>
        </Radio.Group>
      </Form.Item>

      <Form.Item
        name="satellite_port"
        label={t('node:default_port')}
        required
        tooltip={t('node:port_tooltip')}
        rules={[
          {
            pattern: /^([1-9]|[1-9]\d{1,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d{2}|655[0-2]\d|6553[0-5])$/,
            message: t('common:port_invalid'),
          },
        ]}
      >
        <Input placeholder={t('node:please_input_port')} type="number" />
      </Form.Item>

      <Form.Item>
        <Button type="primary" htmlType="submit" loading={createNodeMutation.isPending}>
          {t('common:submit')}
        </Button>

        <Button type="text" onClick={backToList} className="ml-2">
          {t('common:cancel')}
        </Button>
      </Form.Item>
    </Form>
  );
};

export { CreateNodeForm };
