// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';

import { changeLanguage } from '../../../../../translations/loaders';

import CronInput from '../CronInput';

const input = () => screen.getByPlaceholderText('Cron Expression') as HTMLInputElement;

describe('CronInput', () => {
  it('shows exactly its value, and nothing when it has none', () => {
    const { unmount } = render(<CronInput />);
    expect(input()).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    unmount();
    render(<CronInput value="*/5 * * * *" />);
    expect(input()).toHaveValue('*/5 * * * *');
  });

  it('commits a valid expression on blur', () => {
    const onChange = vi.fn();
    render(<CronInput onChange={onChange} />);
    fireEvent.change(input(), { target: { value: '30 2 * * 1' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input());
    expect(onChange).toHaveBeenCalledWith('30 2 * * 1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rejects an invalid expression on blur and keeps the last good value', () => {
    const onChange = vi.fn();
    render(<CronInput onChange={onChange} />);
    fireEvent.change(input(), { target: { value: '99 99 * *' } });
    fireEvent.blur(input());
    expect(screen.getByText('Invalid cron expression. Please check the format.')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    // Typing again clears the error until the next blur.
    fireEvent.change(input(), { target: { value: '99 99 * * *' } });
    expect(screen.queryByText('Invalid cron expression. Please check the format.')).not.toBeInTheDocument();
  });

  it('reports an emptied field as empty and leaves whether that is allowed to the form', () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.change(input(), { target: { value: '   ' } });
    fireEvent.blur(input());
    expect(onChange).toHaveBeenCalledWith('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('flags an invalid initial value straight away', () => {
    render(<CronInput value="not a cron" />);
    expect(screen.getByText('Invalid cron expression. Please check the format.')).toBeInTheDocument();
  });

  it('opens the editor with the next five run times and applies on OK', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));

    expect(await screen.findByText('Cron Editor')).toBeInTheDocument();
    expect(screen.getByText('Next 5 Execution Times:')).toBeInTheDocument();
    await waitFor(() => expect(document.querySelectorAll('.ant-modal pre')).toHaveLength(5));
    // Every preview is a midnight.
    for (const pre of Array.from(document.querySelectorAll('.ant-modal pre'))) {
      expect(pre.textContent).toMatch(/00:00:00/);
    }

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onChange).toHaveBeenCalledWith('0 0 * * *');
    await waitFor(() => {
      const wrap = document.querySelector('.ant-modal-wrap') as HTMLElement | null;
      expect(!wrap || wrap.style.display === 'none').toBe(true);
    });
  });

  it('cancel in the editor changes nothing', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(input()).toHaveValue('0 0 * * *');
  });

  it('supports presets, Clear, and live validation inside the cron editor modal', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');

    // Preset updates the expression and keeps OK enabled.
    fireEvent.click(screen.getByRole('button', { name: 'Weekly (Sun)' }));
    const editorInput = screen.getByLabelText('Cron Expression') as HTMLInputElement;
    expect(editorInput).toHaveValue('0 0 * * 0');

    // Reset sets back to every-minute wildcard.
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(editorInput).toHaveValue('* * * * *');

    // Invalid input inside the modal disables OK and shows the error alert.
    fireEvent.change(editorInput, { target: { value: '99 * * * *' } });
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    // Fixing it re-enables OK and applies the expression.
    fireEvent.change(editorInput, { target: { value: '*/15 * * * *' } });
    expect(screen.getByRole('button', { name: 'OK' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onChange).toHaveBeenCalledWith('*/15 * * * *');
  });

  it('switches visual period controls and updates the expression', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');

    const pickPeriod = async (label: string) => {
      const periodSelect = screen.getByLabelText('Repeat');
      fireEvent.mouseDown(periodSelect);
      const option = await waitFor(() => {
        const el = document.querySelector(`.ant-select-item-option[title="${label}"]`);
        if (!el) throw new Error(`option ${label} missing`);
        return el;
      });
      fireEvent.click(option);
    };

    const editorInput = screen.getByLabelText('Cron Expression') as HTMLInputElement;

    await pickPeriod('Monthly');
    expect(editorInput).toHaveValue('0 0 1 * *');

    await pickPeriod('Yearly');
    expect(editorInput).toHaveValue('0 0 1 1 *');

    await pickPeriod('Hourly');
    expect(editorInput).toHaveValue('0 * * * *');

    await pickPeriod('Every minute');
    expect(editorInput).toHaveValue('* * * * *');
  });

  it('keeps the selected period and control visible when clearing a field selector', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 * * *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');

    // Choose Weekly (Sun): period switches to week and Days of week selector appears.
    fireEvent.click(screen.getByRole('button', { name: 'Weekly (Sun)' }));
    const editorInput = screen.getByLabelText('Cron Expression') as HTMLInputElement;
    expect(editorInput).toHaveValue('0 0 * * 0');
    const weekdaySelect = screen.getByLabelText('Days of week');
    expect(weekdaySelect).toBeInTheDocument();

    // Deselect Sunday from the dropdown so the user can pick Monday instead.
    fireEvent.mouseDown(weekdaySelect);
    const sundayOption = await waitFor(() => {
      const el = document.querySelector('.ant-select-item-option[title="Sunday"]');
      if (!el) throw new Error('Sunday option missing');
      return el;
    });
    fireEvent.click(sundayOption);

    // Expression resets weekday to '*', but period must stay 'week' and keep the weekday selector mounted.
    expect(editorInput).toHaveValue('0 0 * * *');
    expect(screen.getByLabelText('Days of week')).toBeInTheDocument();

    // Pick Monday from the still-visible weekday selector.
    const mondayOption = await waitFor(() => {
      const el = document.querySelector('.ant-select-item-option[title="Monday"]');
      if (!el) throw new Error('Monday option missing');
      return el;
    });
    fireEvent.click(mondayOption);
    expect(editorInput).toHaveValue('0 0 * * 1');
  });

  it('accepts valid Feb 29 leap-year schedules in the modal with 5 preview runs', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 29 2 *" onChange={onChange} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');
    await waitFor(() => expect(document.querySelectorAll('.ant-modal pre')).toHaveLength(5));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'OK' })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onChange).toHaveBeenCalledWith('0 0 29 2 *');
  });

  it('disables visual selectors when the editor input is invalid and expands @macros on commit', async () => {
    const onChange = vi.fn();
    render(<CronInput value="" onChange={onChange} />);

    // Blur expands @daily to standard 5-field cron for LINSTOR controller compatibility.
    fireEvent.change(input(), { target: { value: '@daily' } });
    fireEvent.blur(input());
    expect(onChange).toHaveBeenCalledWith('0 0 * * *');
    expect(input()).toHaveValue('0 0 * * *');

    // Open modal and type invalid text -> visual selectors disable so they cannot overwrite user input.
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');
    const editorInput = screen.getByLabelText('Cron Expression') as HTMLInputElement;
    fireEvent.change(editorInput, { target: { value: '99 * * * *' } });
    expect(screen.getByLabelText('Repeat')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();

    // Typing @hourly re-enables selectors and commits expanded 5-field cron on OK.
    fireEvent.change(editorInput, { target: { value: '@hourly' } });
    expect(screen.getByLabelText('Repeat')).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onChange).toHaveBeenLastCalledWith('0 * * * *');
  });

  it('keeps visual selectors enabled on impossible dates like Feb 31 so the user can recover', async () => {
    const onChange = vi.fn();
    render(<CronInput value="0 0 31 1 *" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');

    const editorInput = screen.getByLabelText('Cron Expression') as HTMLInputElement;
    const monthsSelect = screen.getByLabelText('Months');
    fireEvent.mouseDown(monthsSelect);

    // Add February then remove January -> 0 0 31 2 * (parseable, but never runs).
    const febOption = await waitFor(() => {
      const el = document.querySelector('.ant-select-item-option[title="February"]');
      if (!el) throw new Error('February option missing');
      return el;
    });
    fireEvent.click(febOption);

    const janOption = await waitFor(() => {
      const el = document.querySelector('.ant-select-item-option[title="January"]');
      if (!el) throw new Error('January option missing');
      return el;
    });
    fireEvent.click(janOption);

    expect(editorInput).toHaveValue('0 0 31 2 *');
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    // Selectors remain enabled so the user can change the month back without manual typing.
    expect(screen.getByLabelText('Repeat')).not.toBeDisabled();
    expect(screen.getByLabelText('Months')).not.toBeDisabled();
    expect(screen.getByLabelText('Days of month')).not.toBeDisabled();

    // Add March -> 0 0 31 2,3 * is valid again and re-enables OK.
    const marOption = await waitFor(() => {
      const el = document.querySelector('.ant-select-item-option[title="March"]');
      if (!el) throw new Error('March option missing');
      return el;
    });
    fireEvent.click(marOption);

    expect(editorInput).toHaveValue('0 0 31 2,3 *');
    expect(screen.getByRole('button', { name: 'OK' })).not.toBeDisabled();
  });

  it('explains what is wrong with the expression', async () => {
    render(<CronInput value="0 0 * * *" />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Cron Editor' }));
    await screen.findByText('Cron Editor');
    const editorInput = screen.getByLabelText('Cron Expression');

    fireEvent.change(editorInput, { target: { value: '99 * * * *' } });
    expect(screen.getByText('99 is out of range (0–59).')).toBeInTheDocument();
    fireEvent.change(editorInput, { target: { value: '* * *' } });
    expect(screen.getByText('A cron expression has 5 fields, but this one has 3.')).toBeInTheDocument();
    fireEvent.change(editorInput, { target: { value: '' } });
    expect(screen.getByText('The cron expression is empty.')).toBeInTheDocument();
  });

  it('follows the selected language, including month, weekday and run dates', async () => {
    await changeLanguage(i18n, 'de');
    try {
      render(<CronInput value="0 0 1 3 1" />);
      fireEvent.click(screen.getByRole('button', { name: 'Cron-Editor öffnen' }));
      await screen.findByText('Cron-Editor');

      const modal = document.querySelector('.ant-modal') as HTMLElement;
      for (const text of ['Wiederholen', 'Jährlich', 'Monate', 'Wochentage', 'Zurücksetzen']) {
        expect(within(modal).getAllByText(text).length, text).toBeGreaterThan(0);
      }
      // The selected names are collapsed without a layout, so read them in the lists.
      for (const [select, option] of [
        ['Monate', 'März'],
        ['Wochentage', 'Montag'],
      ]) {
        fireEvent.mouseDown(screen.getByLabelText(select));
        await waitFor(() =>
          expect(document.querySelector(`.ant-select-item-option-selected[title="${option}"]`)).not.toBeNull(),
        );
      }
      const runs = Array.from(modal.querySelectorAll('pre')).map((el) => el.textContent);
      expect(runs).toHaveLength(5);
      runs.forEach((run) => expect(run).toMatch(/ März \d{4} um 00:00:00 /));

      fireEvent.change(screen.getByLabelText('Cron-Ausdruck'), { target: { value: '0 0 31 2 *' } });
      expect(screen.getByText('Dieser Ausdruck wird nie ausgeführt: Das Datum existiert nicht.')).toBeInTheDocument();
    } finally {
      await changeLanguage(i18n, 'en');
    }
  });
});
