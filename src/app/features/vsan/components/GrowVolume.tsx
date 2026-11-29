// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { SizeInput } from '@app/components/SizeInput';
import { useTranslation } from 'react-i18next';
import { logger } from '@app/utils/logger';
import { Form, Modal, notification } from '@app/components/ui';
import { Button } from '@app/components/Button';
import { useEffect, useState } from 'react';
import { clusterPrivateVolumeSizeKib } from '../const';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getResourceGroups, resizeTarget } from '../api';
import { ErrorMessage } from '@app/features/vsan';
import { Checkbox } from '@app/components/Checkbox';

type FormType = {
  size: number;
  use_all: boolean;
};

type GrowVolumeProps = {
  resource: string;
  resource_group: string;
  current_kib: number;
  refetch: () => void;
};

export const GrowVolume = ({ resource, resource_group, current_kib, refetch }: GrowVolumeProps) => {
  const { t } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [api, contextHolder] = notification.useNotification();
  const [form] = Form.useForm<FormType>();
  const use_all = Form.useWatch('use_all', form);

  const { data: resourceGroups } = useQuery({
    queryKey: ['getResourceGroupDataFromVSAN'],
    queryFn: () => getResourceGroups(),
  });

  const resizeMutation = useMutation({
    mutationFn: (data: { size: number }) => resizeTarget(resource, data),
    onError: (err: ErrorMessage) => {
      api.error({
        title: err?.message,
        description: err?.detail || err?.explanation,
        duration: 0,
      });
    },
    onSuccess: () => {
      api.success({
        title: t('vsan:resize_success'),
      });
      refetch();
      setModalOpen(false);
    },
  });

  useEffect(() => {
    let maxVolumeSize = 0;
    const selectedRG = resourceGroups?.data?.find((e) => e.name === resource_group);
    if (selectedRG) {
      maxVolumeSize = selectedRG?.max_volume_size - clusterPrivateVolumeSizeKib;
    }

    if (use_all) {
      form.setFieldValue('size', maxVolumeSize);
    }
  }, [form, resourceGroups, resource_group, use_all]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      resizeMutation.mutate({
        size: values.size,
      });
    } catch (error) {
      logger.debug(error);
    }
  };
  const handleCancel = () => {
    setModalOpen(false);
    form.resetFields();
  };
  return (
    <>
      {contextHolder}
      <Button type="primary" onClick={() => setModalOpen(true)}>
        Grow
      </Button>

      <Modal
        title={t('common:grow_volume')}
        open={modalOpen}
        onCancel={handleCancel}
        width={600}
        destroyOnHidden
        footer={
          <div className="flex justify-end gap-2">
            <Button type="secondary" onClick={handleCancel}>
              {t('common:cancel')}
            </Button>
            <Button type="primary" onClick={handleOk} loading={resizeMutation.isPending}>
              Grow
            </Button>
          </div>
        }
      >
        {/* Dropped with the dialog, so the next opening starts from its own object, not what was entered last. */}
        <Form<FormType>
          size="large"
          form={form}
          initialValues={{
            size: current_kib,
          }}
          clearOnDestroy
        >
          <Form.Item label={t('common:size')}>
            {/* The size takes the room there is; the checkbox goes below it when there is none. */}
            <div className="flex flex-wrap items-center gap-x-4">
              <Form.Item name="size" className="min-w-[220px] flex-1" required>
                {use_all ? <SizeInput disabled={use_all} /> : <SizeInput defaultUnit="KiB" />}
              </Form.Item>
              <Form.Item name="use_all" valuePropName="checked">
                <Checkbox>{t('vsan:use_all_available')}</Checkbox>
              </Form.Item>
            </div>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
