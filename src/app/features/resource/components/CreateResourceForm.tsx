// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useMutation, useQuery } from '@tanstack/react-query';
import { Form } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { Button } from '@app/components/Button';
import { useNavigate, useParams } from 'react-router-dom';
import { uniqBy } from '@app/utils/collection';

import { useStoragePools } from '@app/features/storagePool';
import { useResourceDefinitions } from '@app/features/resourceDefinition';
import { useNodes } from '@app/features/node';
import { fullySuccess } from '@app/features/requests';
import { autoPlace, resourceCreateOnNode, resourceModify, getResources } from '../api';
import { useInvalidateResourcesView } from '../hooks/useResourcesView';
import { AutoPlaceRequestBody, ResourceCreateRequestBody, ResourceModifyRequestBody } from '../types';
import { useTranslation } from 'react-i18next';
import { Switch } from '@app/components/Switch';
import { InlineFormItem } from '@app/components/InlineFormItem';

import { Radio } from '@app/components/Radio';

type FormType = {
  allocate_method: 'manual' | 'auto';
  name: string;
  node: string;
  storage_pool: string;
  size: number;
  deploy: boolean;
  place_count: number;
  diskless: boolean;
  network_preference: string;
  DRBD_DISKLESS: boolean;
};

type CreateResourceFormProps = {
  isEdit?: boolean;
  initialValues?: Partial<FormType>;
};

const CreateResourceForm = ({ isEdit, initialValues }: CreateResourceFormProps) => {
  const navigate = useNavigate();
  const { resource, node: nodeFromURL } = useParams() as { resource: string; node: string };
  const [form] = Form.useForm<FormType>();
  const { isPending: resourceDefinitionIsLoading, data: resourceDefinitions } = useResourceDefinitions();
  const allocate_method = Form.useWatch('allocate_method', form);
  const node = Form.useWatch('node', form);
  const name = Form.useWatch('name', form);
  const { t } = useTranslation(['resource', 'common']);

  const backToList = () => {
    navigate(-1);
  };

  const { isPending: nodesIsLoading, data: nodes } = useNodes();

  const { isPending: storagePoolsIsLoading, data: storagePools } = useStoragePools({
    nodes: [node],
  });

  const { data: nodesHaveSelectedResource } = useQuery({
    queryKey: ['getResourceByName', name],
    queryFn: async () => {
      const resources = await getResources({
        resources: [name],
      });
      const nodesList = resources?.data?.map((e) => e.node_name);
      return nodesList;
    },
    enabled: !!name,
  });

  const invalidateResourcesView = useInvalidateResourcesView();

  const createResourceMutation = useMutation({
    mutationFn: (
      data: ResourceCreateRequestBody & {
        node: string;
        resource_name: string;
      },
    ) => {
      const { node, resource_name, ...rest } = data;
      return resourceCreateOnNode(resource_name, node, rest);
    },
    // Settled, not only succeeded: a create that failed without a reply may
    // still have reached the controller.
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const updateMutation = useMutation({
    mutationFn: (
      data: ResourceModifyRequestBody & {
        resource: string;
        node: string;
      },
    ) => {
      const { resource, node, ...rest } = data;
      return resourceModify(resource, node, rest);
    },
  });

  const autoPlaceMutation = useMutation({
    mutationFn: (
      data: AutoPlaceRequestBody & {
        resource: string;
      },
    ) => {
      const { resource, ...rest } = data;
      return autoPlace(resource, rest);
    },
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const onFinish = async (values: FormType) => {
    if (isEdit) {
      let updateData: ResourceModifyRequestBody;

      if (values.network_preference !== '') {
        updateData = {
          override_props: { StorPoolName: values.storage_pool, PrefNic: values.network_preference },
          delete_props: [],
        };
      } else {
        updateData = { override_props: { StorPoolName: values.storage_pool }, delete_props: ['PrefNic'] };
      }

      await updateMutation.mutateAsync({
        resource,
        node: nodeFromURL,
        ...updateData,
      });

      return;
    }

    if (values.allocate_method === 'manual') {
      const IS_DRBD_DISKLESS = values.storage_pool === 'DRBD_DISKLESS';
      const props: Record<string, string> = IS_DRBD_DISKLESS ? {} : { StorPoolName: values.storage_pool };

      const resourceData = {
        resource: {
          name: values.name,
          node_name: values.node,
          props,
        },
      };

      if (values.diskless) {
        Object.assign(resourceData, {
          resource: {
            ...resourceData.resource,
            flags: ['DISKLESS'],
          },
        });
      }

      if (IS_DRBD_DISKLESS) {
        Object.assign(resourceData, {
          resource: {
            ...resourceData.resource,
            flags: ['DRBD_DISKLESS'],
          },
        });
      }

      const createResourceRes = await createResourceMutation.mutateAsync({
        node: values.node,
        resource_name: values.name,
        ...resourceData,
      });

      if (fullySuccess(createResourceRes.data)) {
        backToList();
      }
    } else {
      const placeData = {
        diskless_on_remaining: values.diskless,
        select_filter: { place_count: Number(values.place_count), storage_pool: values.storage_pool },
      };

      const autoPlaceRes = await autoPlaceMutation.mutateAsync({
        resource: values.name,
        ...placeData,
      });

      if (fullySuccess(autoPlaceRes.data)) {
        backToList();
      }
    }
  };

  const isLoading = createResourceMutation.isPending || autoPlaceMutation.isPending;
  const isDisabled = resourceDefinitionIsLoading || storagePoolsIsLoading || nodesIsLoading;
  const isAuto = allocate_method === 'auto';

  const spList = isAuto
    ? uniqBy(storagePools, 'storage_pool_name')
        ?.filter((e) => {
          return e.provider_kind !== 'DISKLESS';
        })
        .map((e) => ({
          label: e.storage_pool_name,
          value: e.storage_pool_name,
        }))
    : uniqBy(storagePools, 'storage_pool_name')?.map((e) => ({
        label: e.storage_pool_name,
        value: e.storage_pool_name,
      }));

  const DRBD_DISKLESS = {
    label: '<DRBD_DISKLESS>',
    value: 'DRBD_DISKLESS',
  };

  return (
    <Form<FormType>
      className="max-w-[700px]"
      size="large"
      layout="vertical"
      form={form}
      initialValues={{
        allocate_method: 'auto',
        place_count: 2,
        ...initialValues,
        ...(isEdit ? { node: nodeFromURL } : {}),
      }}
      onFinish={onFinish}
    >
      <Form.Item
        label={t('common:resource_definition_name')}
        name="name"
        required
        rules={[
          {
            required: true,
            message: t('common:resource_definition_name_required'),
          },
        ]}
      >
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder={t('resource:please_select_resource_definition_group')}
          options={resourceDefinitions?.map((e) => ({
            label: e.name,
            value: e.name,
          }))}
          disabled={isEdit}
        />
      </Form.Item>

      {!isEdit && (
        <Form.Item label={t('common:allocate_method')} name="allocate_method" required>
          <Radio.Group>
            <Radio value="auto">{t('common:auto')}</Radio>
            <Radio value="manual">{t('common:manual')}</Radio>
          </Radio.Group>
        </Form.Item>
      )}

      {/* Edit only ever changes the pool of one placed resource, so it uses
          the manual layout with the node pinned to the one from the route.
          It used to render no editable field at all: the radio that switches
          to manual is hidden in edit mode. */}
      {(allocate_method === 'manual' || isEdit) && (
        <>
          <Form.Item
            label={t('common:node')}
            name="node"
            required
            rules={[{ required: true, message: t('common:nodes_required') }]}
          >
            <Select
              allowClear
              disabled={isEdit}
              placeholder={t('error_report:please_select_node')}
              options={nodes
                ?.filter((node) => !nodesHaveSelectedResource?.includes(node.name))
                .map((e) => ({
                  label: e.name,
                  value: e.name,
                }))}
            />
          </Form.Item>

          <Form.Item label={t('common:storage_pool')} name="storage_pool">
            <Select
              allowClear
              placeholder={t('resource:please_select_storage_pool')}
              options={[DRBD_DISKLESS, ...spList]}
            />
          </Form.Item>
        </>
      )}

      {!isEdit && allocate_method !== 'manual' && (
        <>
          <Form.Item label={t('common:storage_pool')} name="storage_pool">
            <Select allowClear placeholder={t('resource:please_select_storage_pool')} options={spList} />
          </Form.Item>
          <Form.Item name="place_count" label={t('common:place_count')} required>
            <Input placeholder={t('resource:please_input_place_count')} type="number" min={0} />
          </Form.Item>

          <InlineFormItem name="diskless" label={t('common:diskless_on_remaining')}>
            <Switch />
          </InlineFormItem>
        </>
      )}

      <Form.Item>
        <Button type="primary" htmlType="submit" loading={isLoading} disabled={isDisabled}>
          {t('common:submit')}
        </Button>

        <Button type="secondary" onClick={backToList} className="ml-[1em]">
          {t('common:cancel')}
        </Button>
      </Form.Item>
    </Form>
  );
};

export { CreateResourceForm };
