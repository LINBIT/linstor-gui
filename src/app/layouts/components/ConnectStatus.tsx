// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';

import { useTranslation } from 'react-i18next';
import { Tooltip } from '@app/components/ui';

import './ConnectStatus.css';

import { useQuery } from '@tanstack/react-query';
import { getControllerConfig } from '@app/features/node/api';
import { ConnectedIcon, DisconnectedIcon } from '@app/components/SVGIcon';

const ConnectStatus: React.FC = () => {
  const { isPending, error } = useQuery({
    queryKey: ['getControllerConfig'],
    queryFn: getControllerConfig,
  });

  const { t } = useTranslation('common');

  if (isPending) {
    return null;
  }

  return (
    <div className={`connect__status${error ? ' connect__status--disconnected' : ''}`}>
      {error ? (
        <Tooltip title={t('disconnected')}>
          <div className="inline-block">
            <DisconnectedIcon />
          </div>
        </Tooltip>
      ) : (
        <Tooltip title={t('connected')}>
          <div className="inline-block">
            <ConnectedIcon />
          </div>
        </Tooltip>
      )}
    </div>
  );
};

export default ConnectStatus;
