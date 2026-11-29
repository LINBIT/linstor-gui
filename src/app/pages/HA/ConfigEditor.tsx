// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState, useEffect, useRef } from 'react';
import { logger } from '@app/utils/logger';
import { useTranslation } from 'react-i18next';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { Typography, Skeleton, Spin, Card, Modal, message } from '@app/components/ui';

import PageBasic from '@app/components/PageBasic';
import { Button } from '@app/components/Button';
import { OcfAgentEditor, OcfAgentEditorRef } from '@app/components/OcfAgentEditor';
import { useFileContent, useHA, useCreateFile, useDeployFile } from '@app/features/ha/useHA';
import { withQuietToasts } from '@app/utils/toast';
import type { SavedReactorConfig } from '@app/features/ha/haStatus';

const { Text } = Typography;

const ConfigEditor = () => {
  const { t } = useTranslation(['ha', 'common']);
  const { resourceName } = useParams<{ resourceName: string }>();
  const isCreate = !resourceName;
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(location.search);
  const urlFilePath = searchParams.get('filePath');

  const editorRef = useRef<OcfAgentEditorRef>(null);

  const { data: haResources, isPending: haLoading } = useHA();
  const [filePath, setFilePath] = useState<string | null>(urlFilePath);

  useEffect(() => {
    if (!isCreate && !filePath && haResources && resourceName) {
      const resource = haResources.find((r) => r.name === resourceName);
      if (resource?.props) {
        const configFiles = Object.keys(resource.props).filter((key) => key.startsWith('files/etc/drbd-reactor.d/'));
        if (configFiles.length > 0) {
          setFilePath(configFiles[0]);
        }
      }
    }
  }, [isCreate, filePath, haResources, resourceName]);

  const { data: fileContent, isLoading: contentLoading } = useFileContent(isCreate ? '' : filePath || '');
  const [tomlContent, setTomlContent] = useState<string>('');
  const [loaded, setLoaded] = useState(isCreate); // Loaded by default for create mode

  const { mutateAsync: createFileAsync, isPending: isCreating } = useCreateFile();
  const { mutateAsync: deployFileAsync, isPending: isDeploying } = useDeployFile();

  const [showDirtyModal, setShowDirtyModal] = useState(false);

  useEffect(() => {
    if (isCreate) return;

    if (fileContent?.data) {
      const fileData = fileContent.data as { path?: string; content?: string };
      const content = fileData?.content;
      if (content) {
        try {
          const decoded = atob(content);
          setTomlContent(decoded);
        } catch (e) {
          logger.error('Failed to decode file content:', e);
          setTomlContent(content);
        }
      } else {
        setTomlContent('');
      }
      setLoaded(true);
    }
  }, [isCreate, fileContent]);

  const handleCancel = () => {
    navigate('/reactor');
  };

  const handleBack = () => {
    if (editorRef.current?.isDirty()) {
      setShowDirtyModal(true);
    } else {
      handleCancel();
    }
  };

  const handleSave = async (content: string, resourceName: string, newFilePath?: string) => {
    let targetPath = isCreate ? newFilePath : filePath;
    if (targetPath) {
      // Clean up path: strip 'files/' prefix and ensure single leading slash
      targetPath = targetPath.replace(/^files\//, '');
      if (!targetPath.startsWith('/')) {
        targetPath = '/' + targetPath;
      }

      // Writing the file and deploying it are one action: their replies stay
      // quiet and one message reports the outcome. A refused step (the
      // mutations reject on an error reply) keeps the editor open.
      const path = targetPath;
      try {
        await withQuietToasts(async () => {
          await createFileAsync({ filePath: path, content: btoa(content) });
          if (isCreate) {
            await deployFileAsync({ resourceName, filePath: path });
          }
        });
        message.success(t('common:operation_success'));
        // The list reads the status of this config until drbd-reactor has started it.
        const savedReactorConfig: SavedReactorConfig = { resourceName, created: isCreate };
        navigate('/reactor', { state: { savedReactorConfig } });
      } catch (e) {
        logger.error('Failed to save/deploy:', e);
        message.error({
          content: t('common:failed_to_save', { message: e instanceof Error ? e.message : String(e) }),
          duration: 10,
        });
      }
    }
  };

  if (!isCreate && (!resourceName || (haResources && !haLoading && !filePath))) {
    return (
      <PageBasic title={t('ha:edit_config')} showBack>
        <Card>
          <Text type="danger">{t('common:invalid_request')}</Text>
        </Card>
      </PageBasic>
    );
  }

  // Reading the config shows the editor's shape; saving it keeps the spinner,
  // as nothing new is coming to fill that shape.
  const isReading = !isCreate && (haLoading || contentLoading || !loaded);
  const isSaving = isCreating || isDeploying;

  return (
    <PageBasic
      title={isCreate ? t('ha:create_resource') : `${t('ha:edit_config')}: ${resourceName}`}
      showBack
      onBack={handleBack}
    >
      <Card
        className="flex flex-col h-[calc(100vh-160px)]"
        styles={{ body: { flex: 1, overflow: 'hidden', padding: 0 } }}
      >
        {isReading ? (
          <div className="p-6">
            <Skeleton active paragraph={{ rows: 10 }} />
          </div>
        ) : isSaving ? (
          <div className="flex justify-center items-center h-full">
            <Spin description={t('common:loading')} />
          </div>
        ) : (
          <OcfAgentEditor
            ref={editorRef}
            mode={isCreate ? 'create' : 'edit'}
            profile={isCreate ? null : { name: resourceName!, id: resourceName! }}
            tomlContent={tomlContent}
            hideTitle
            onSave={handleSave}
            onCancel={handleCancel}
          />
        )}
      </Card>

      <Modal
        title={t('common:unsaved_changes')}
        open={showDirtyModal}
        onCancel={() => setShowDirtyModal(false)}
        footer={[
          <Button key="no" onClick={() => setShowDirtyModal(false)}>
            {t('common:no')}
          </Button>,
          <Button key="yes" type="primary" onClick={() => handleCancel()}>
            {t('common:yes')}
          </Button>,
        ]}
      >
        <p>{t('common:unsaved_changes_desc')}</p>
      </Modal>
    </PageBasic>
  );
};

export default ConfigEditor;
