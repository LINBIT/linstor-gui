// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Form, Modal } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Button } from '@app/components/Button';

import { autoPlace } from '../api';
import { AutoPlaceRequestBody } from '../types';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@app/components/Checkbox';
import { useInvalidateResourcesView } from '@app/features/resource/hooks/useResourcesView';

type FormType = {
  place_count: number;
  diskless: boolean;
};

type SpawnFormProps = {
  resource?: string;
};

const SpawnForm = ({ resource }: SpawnFormProps) => {
  const [showSpawnForm, setShowSpawnForm] = useState(false);
  const [form] = Form.useForm<FormType>();
  const { t } = useTranslation(['common', 'resource_definitions']);

  const invalidateResourcesView = useInvalidateResourcesView();

  const autoPlaceMutation = useMutation({
    mutationFn: (data: AutoPlaceRequestBody) => {
      return autoPlace(resource ?? '', data);
    },
    // Settled, not only succeeded: a placement that failed without a reply may
    // still have placed replicas.
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const onFinish = async (values: FormType) => {
    const deployData = {
      diskless_on_remaining: values.diskless,
      select_filter: { place_count: Number(values.place_count) },
    };

    autoPlaceMutation.mutate(deployData);
    setShowSpawnForm(false);
  };

  return (
    <>
      <Button type="primary" onClick={() => setShowSpawnForm(true)}>
        {t('common:spawn')}
      </Button>
      <Modal
        title={t('common:spawn')}
        open={showSpawnForm}
        onCancel={() => setShowSpawnForm(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="secondary" onClick={() => setShowSpawnForm(false)}>
              {t('common:cancel')}
            </Button>
            <Button
              type="primary"
              onClick={() => onFinish(form.getFieldsValue())}
              loading={autoPlaceMutation.isPending}
            >
              {t('common:spawn')}
            </Button>
          </div>
        }
        width={800}
      >
        <Form<FormType>
          className="max-w-[700px]"
          size="large"
          layout="vertical"
          form={form}
          initialValues={{
            place_count: 1,
          }}
          onFinish={onFinish}
        >
          <Form.Item name="place_count" label={t('common:place_count')} required>
            <Input placeholder={t('resource:please_input_place_count')} type="number" min={0} />
          </Form.Item>

          <Form.Item name="diskless" valuePropName="checked">
            <Checkbox>{t('common:diskless_on_remaining')}</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export { SpawnForm };
