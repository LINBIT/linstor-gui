// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Space, Alert } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { CronExpressionParser } from 'cron-parser';
import { Cron, CronError } from 'react-js-cron';
import { Button } from '@app/components/Button';

import { useCronReducer } from './useCronReducer';

import 'react-js-cron/dist/styles.css';

interface CronInputProps {
  value?: string; // cron expression value, e.g., '* * * * *'
  onChange?: (value: string) => void; // callback when value changes
}

// Validate cron expression. An empty field is not an error here: whether a
// value is required is the form's rule to state.
const validateCronExpression = (expression: string): string | null => {
  if (!expression.trim()) {
    return null;
  }

  try {
    CronExpressionParser.parse(expression);
    return null;
  } catch {
    return 'Invalid cron expression. Please check the format.';
  }
};

// Shows exactly its value: a default shown here but not in the form would be
// a value the form does not have. A form that wants one sets it as initial value.
const CronInput: React.FC<CronInputProps> = ({ value = '', onChange }) => {
  const { t } = useTranslation();
  const [values, dispatchValues] = useCronReducer(value);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tempCronValue, setTempCronValue] = useState('');
  // Preview next executions for temporary value in modal
  const [previewExecutions, setPreviewExecutions] = useState<string[]>([]);
  // Error handling
  const [error, setError] = useState<CronError>(undefined);
  // Input validation error; the initial value is checked once, up front.
  const [inputError, setInputError] = useState<string | null>(() => validateCronExpression(value));

  // Update the cron value when it changes in the modal
  const handleCronChange = (newValue: string) => {
    setTempCronValue(newValue);
  };

  // Update the input value when it changes in the input field
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = event.target.value;
    // Clear error on change
    setInputError(null);

    dispatchValues({
      type: 'set_input_value',
      value: newValue,
    });
  };

  // Update the cron value when the input field loses focus
  const handleInputBlur = () => {
    const expression = values.inputValue.trim() ? values.inputValue : '';
    const error = validateCronExpression(expression);
    setInputError(error);

    if (!error) {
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
    if (error) return;

    // Update both cron value and input value
    dispatchValues({
      type: 'set_values',
      value: tempCronValue,
    });
    if (onChange) {
      onChange(tempCronValue);
    }
    setIsModalOpen(false);
  };

  // Open modal and initialize temporary value
  const handleOpenModal = () => {
    setTempCronValue(values.cronValue);
    setIsModalOpen(true);
  };

  // Handle errors from Cron component
  const handleError = (err: CronError) => {
    setError(err);
  };

  useEffect(() => {
    if (!tempCronValue) return;

    try {
      const interval = CronExpressionParser.parse(tempCronValue);
      const nextTimes = [];
      for (let i = 0; i < 5; i++) {
        nextTimes.push(interval.next().toString());
      }
      setPreviewExecutions(nextTimes);
    } catch {
      setPreviewExecutions(['Invalid Cron Expression']);
    }
  }, [tempCronValue]);

  return (
    <div className="cron-input-container">
      <Input
        value={values.inputValue}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        placeholder={t('schedule:cron_expression')}
        status={inputError ? 'error' : ''}
        addonAfter={
          <Button type="link" onClick={handleOpenModal}>
            {t('schedule:open_cron_editor')}
          </Button>
        }
      />

      {inputError && (
        <div className="mt-1">
          <Alert title={inputError} type="error" showIcon className="py-0.5 px-2 text-[12px]" />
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
            <Button type="primary" onClick={handleOk} disabled={!!error}>
              {t('common:ok')}
            </Button>
          </Space>
        }
        width={800}
        destroyOnHidden
        height={600}
      >
        <div className="min-h-[100px]">
          <Cron value={tempCronValue} setValue={handleCronChange} onError={handleError} displayError={false} />
        </div>

        {error && (
          <div className="mt-2">
            <Alert
              title={t('schedule:invalid_cron_expression')}
              description={error.description}
              type="error"
              showIcon
            />
          </div>
        )}

        <div className="mt-4">
          <h3>{t('schedule:next_executions')}</h3>
          <ul>
            {previewExecutions.map((time, index) => (
              <li key={index}>
                <pre>{time}</pre>
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </div>
  );
};

export default CronInput;
