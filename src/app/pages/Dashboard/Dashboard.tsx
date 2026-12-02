// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';

import PageBasic from '@app/components/PageBasic';
import { StoragePoolInfo, StoragePoolInfoSkeleton } from '@app/components/StoragePoolInfo';
import { FaultyList } from '@app/features/resource';
import { SetupClusterCard, useClusterEmpty } from '@app/features/clusterSetup';

// Only an empty cluster offers the wizard, and only after a click: its forms
// (Steps, InputNumber, Radio, Table…) are not part of every Dashboard load.
const SetupClusterWizard = lazy(() =>
  import('@app/features/clusterSetup/components/SetupClusterWizard').then((m) => ({ default: m.SetupClusterWizard })),
);

const Dashboard: React.FunctionComponent = () => {
  const { t } = useTranslation(['dashboard', 'common']);
  const { empty, dismissed, isFetched, dismiss, refetch } = useClusterEmpty();
  const [wizardOpen, setWizardOpen] = useState(false);
  // Mounted from the first click on, so closing still animates.
  const [wizardUsed, setWizardUsed] = useState(false);

  // Don't flash either layout before the node count resolves: the overview's
  // shape, as most clusters have nodes and land on it.
  if (!isFetched) {
    return (
      <PageBasic title={t('dashboard:title')}>
        <StoragePoolInfoSkeleton />
      </PageBasic>
    );
  }

  const showSetup = empty && !dismissed;

  return (
    <PageBasic title={t('dashboard:title')}>
      {showSetup ? (
        <>
          <div className="mb-4">
            <SetupClusterCard
              onStart={() => {
                setWizardUsed(true);
                setWizardOpen(true);
              }}
              onDismiss={dismiss}
            />
          </div>
          {wizardUsed && (
            <Suspense fallback={null}>
              <SetupClusterWizard
                open={wizardOpen}
                onClose={() => setWizardOpen(false)}
                onCompleted={() => refetch()}
              />
            </Suspense>
          )}
        </>
      ) : (
        <>
          <StoragePoolInfo />
          <FaultyList />
        </>
      )}
    </PageBasic>
  );
};

export default Dashboard;
