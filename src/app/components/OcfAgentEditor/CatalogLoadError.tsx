// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useTranslation } from 'react-i18next';
import { Alert } from 'antd';
import { Button } from '@app/components/Button';

interface CatalogLoadErrorProps {
  onRetry: () => void;
  className?: string;
}

/** Says that an agent catalog could not be downloaded, and loads it again on request. */
export const CatalogLoadError = ({ onRetry, className }: CatalogLoadErrorProps) => {
  const { t } = useTranslation();

  return (
    <Alert
      type="error"
      showIcon
      className={className}
      title={t('common:agent_catalog_load_failed')}
      description={t('common:agent_catalog_load_failed_hint')}
      action={
        <Button size="small" onClick={onRetry}>
          {t('common:retry')}
        </Button>
      }
    />
  );
};
