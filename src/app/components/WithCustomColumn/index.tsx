// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useState } from 'react';
import { logger } from '@app/utils/logger';
import { Tooltip } from 'antd';
import AddColumnModal from './AddColumnModal';
import { uniqBy } from '@app/utils/collection';
import { DeleteOutlined, PlusCircleOutlined } from '@ant-design/icons';
import ResetIcon from './reset.svg?raw';
import InlineSvg from '@app/components/SVGIcon/InlineSvg';
import { useTranslation } from 'react-i18next';
import { Button } from '@app/components/Button';

interface CustomColumn {
  title: React.ReactNode;
  dataIndex: string;
  key: string;
  render?: (text: string, record: Record<string, unknown>) => React.ReactNode;
  isCustom?: boolean;
}

interface WithCustomColumnsProps {
  initialColumns: CustomColumn[];
  dataSource: Record<string, unknown>[];
  storageKey: string;
}

const withCustomColumns = <P extends object>(
  WrappedComponent: React.ComponentType<P & { columns: CustomColumn[]; dataSource: Record<string, unknown>[] }>,
) => {
  const WithCustomColumns: React.FC<P & WithCustomColumnsProps> = ({
    initialColumns,
    dataSource: initialDataSource,
    storageKey,
    ...props
  }) => {
    const [columns, setColumns] = useState<CustomColumn[]>(() => {
      const savedColumns = localStorage.getItem(`${storageKey}-columns`);
      if (savedColumns) {
        try {
          const parsedColumns = JSON.parse(savedColumns);
          return parsedColumns.map((savedCol: CustomColumn) => {
            const originalCol = initialColumns.find((col) => col.title === savedCol.title);
            return {
              ...originalCol,
              ...savedCol,
              render:
                originalCol?.render ||
                ((text: string, record: Record<string, unknown> & { parent: { props: Record<string, unknown> } }) =>
                  record.parent.props[savedCol.dataIndex] || text),
            };
          });
        } catch (error) {
          // If localStorage data is corrupted, fall back to initial columns
          logger.warn('Failed to parse saved columns from localStorage:', error);
          return initialColumns;
        }
      }
      return initialColumns;
    });

    const { t } = useTranslation('common');

    const [dataSource] = useState(initialDataSource);
    const [isModalVisible, setIsModalVisible] = useState(false);

    const showModal = () => setIsModalVisible(true);

    const handleAddColumn = (newColumn: { dataIndex: string; title: string }) => {
      setColumns((prevColumns) => {
        const updatedColumns = [
          ...prevColumns.slice(0, -1),
          {
            ...newColumn,
            key: newColumn.dataIndex,
            isCustom: true,
            render: (text: string, record: Record<string, unknown>) =>
              ((record as { parent?: { props?: Record<string, unknown> } }).parent?.props?.[newColumn.dataIndex] ??
                text) as React.ReactNode,
          },
          prevColumns[prevColumns.length - 1],
        ];

        saveColumnsToLocalStorage(updatedColumns);
        return updatedColumns;
      });
      setIsModalVisible(false);
    };

    const handleRemoveColumn = (dataIndex: string) => {
      setColumns((prevColumns) => {
        const updatedColumns = prevColumns.filter((col) => col.dataIndex !== dataIndex);
        saveColumnsToLocalStorage(updatedColumns);
        return updatedColumns;
      });
    };

    const resetColumns = () => {
      setColumns(initialColumns);
      localStorage.removeItem(`${storageKey}-columns`);
    };

    const saveColumnsToLocalStorage = (columnsToSave: CustomColumn[]) => {
      const columnsToPersist = columnsToSave.map(({ title, dataIndex, key, isCustom }) => ({
        title,
        dataIndex,
        key,
        isCustom,
      }));
      localStorage.setItem(`${storageKey}-columns`, JSON.stringify(columnsToPersist));
    };

    const options = uniqBy(
      initialDataSource.flatMap((e) =>
        Object.keys((e as { parent?: { props?: Record<string, unknown> } }).parent?.props ?? {}).map((key) => ({
          label: key,
          value: key,
        })),
      ),
      'label',
    );

    return (
      <div>
        <div className="flex justify-end">
          <Tooltip title={t('add_column')}>
            <Button shape="circle" onClick={showModal} type="primary" icon={<PlusCircleOutlined />} />
          </Tooltip>

          <Tooltip title={t('reset_column')}>
            <Button shape="circle" onClick={resetColumns} className="ml-2 flex items-center justify-center">
              <InlineSvg svg={ResetIcon} width="16" height="16" />
            </Button>
          </Tooltip>
        </div>

        <AddColumnModal
          isVisible={isModalVisible}
          onConfirm={handleAddColumn}
          onCancel={() => setIsModalVisible(false)}
          options={options}
        />
        <WrappedComponent
          {...(props as P)}
          columns={columns.map((col) => ({
            ...col,
            title: col.isCustom ? (
              <div className="flex justify-between">
                {col.title}
                <Button shape="circle" onClick={() => handleRemoveColumn(col.dataIndex)} icon={<DeleteOutlined />} />
              </div>
            ) : (
              col.title
            ),
          }))}
          dataSource={dataSource}
        />
      </div>
    );
  };

  return WithCustomColumns;
};

export default withCustomColumns;
