// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Space, Alert } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Button } from '@app/components/Button';

import CronEditor from './CronEditor';
import { CronExpressionError, expandCronExpression, getNextCronRuns, isValidCronExpression } from './cronExpression';
import { useCronReducer } from './useCronReducer';

interface CronInputProps {
  value?: string; // cron expression value, e.g., '* * * * *'
  onChange?: (value: string) => void; // callback when value changes
}

// Shows exactly its value: a default shown here but not in the form would be
// a value the form does not have. A form that wants one sets it as initial value.
const CronInput: React.FC<CronInputProps> = ({ value = '', onChange }) => {
  const { t, i18n } = useTranslation();
  const [values, dispatchValues] = useCronReducer(value);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tempCronValue, setTempCronValue] = useState('');
  // Input validation error; the initial value is checked once, up front.
  const [inputInvalid, setInputInvalid] = useState(() => !isValidCronExpression(value));

  const { runs, editorError } = useMemo((): { runs: Date[]; editorError: CronExpressionError | null } => {
    if (!isModalOpen) {
      return { runs: [], editorError: null };
    }
    try {
      return { runs: getNextCronRuns(tempCronValue, 5), editorError: null };
    } catch (err) {
      if (err instanceof CronExpressionError) {
        return { runs: [], editorError: err };
      }
      throw err;
    }
  }, [isModalOpen, tempCronValue]);

  // With the time zone: the times shown are the browser's.
  const runFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full', timeStyle: 'long', hourCycle: 'h23' }),
    [i18n.language],
  );

  // Update the cron value when it changes in the modal
  const handleCronChange = (newValue: string) => {
    setTempCronValue(newValue);
  };

  // Update the input value when it changes in the input field
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = event.target.value;
    // Clear error on change
    setInputInvalid(false);

    dispatchValues({
      type: 'set_input_value',
      value: newValue,
    });
  };

  // Update the cron value when the input field loses focus
  const handleInputBlur = () => {
    const raw = values.inputValue.trim();
    const expression = raw ? expandCronExpression(raw) : '';
    const valid = isValidCronExpression(expression);
    setInputInvalid(!valid);

    if (valid) {
      dispatchValues({
        type: 'set_values',
        value: expression,
      });
      if (onChange) {
        onChange(expression);
      }
    }
  };

  // Close the modal and reset the input value to the cron value
  const handleModalClose = () => {
    setIsModalOpen(false);
  };

  // Handle OK button click
  const handleOk = () => {
    // Don't apply if there's an error
    if (editorError) return;

    const normalized = expandCronExpression(tempCronValue);
    // Update both cron value and input value
    dispatchValues({
      type: 'set_values',
      value: normalized,
    });
    setInputInvalid(false);
    if (onChange) {
      onChange(normalized);
    }
    setIsModalOpen(false);
  };

  // Open modal and initialize temporary value
  const handleOpenModal = () => {
    setTempCronValue(values.cronValue || '0 0 * * *');
    setIsModalOpen(true);
  };

  return (
    <div className="cron-input-container">
      <Input
        value={values.inputValue}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        placeholder={t('schedule:cron_expression')}
        status={inputInvalid ? 'error' : ''}
        addonAfter={
          <Button type="link" onClick={handleOpenModal}>
            {t('schedule:open_cron_editor')}
          </Button>
        }
      />

      {inputInvalid && (
        <div className="mt-1">
          <Alert title={t('schedule:cron_check_format')} type="error" showIcon className="py-0.5 px-2 text-[12px]" />
        </div>
      )}

      <Modal
        title={t('schedule:cron_editor')}
        open={isModalOpen}
        onCancel={handleModalClose}
        footer={
          <Space>
            <Button type="secondary" onClick={handleModalClose}>
              {t('common:cancel')}
            </Button>
            <Button type="primary" onClick={handleOk} disabled={!!editorError}>
              {t('common:ok')}
            </Button>
          </Space>
        }
        width={800}
        destroyOnHidden
      >
        <div className="min-h-[100px] pt-2">
          <CronEditor value={tempCronValue} onChange={handleCronChange} hasError={!!editorError} />
        </div>

        {editorError && (
          <div className="mt-2">
            <Alert
              title={t('schedule:invalid_cron_expression')}
              description={t(`schedule:cron_error_${editorError.code}`, editorError.params)}
              type="error"
              showIcon
            />
          </div>
        )}

        <div className="mt-4">
          <h3>{t('schedule:next_executions')}</h3>
          <ul>
            {runs.map((run) => (
              <li key={run.getTime()}>
                <pre>{runFormat.format(run)}</pre>
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </div>
  );
};

export default CronInput;
