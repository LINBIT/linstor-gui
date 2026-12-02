// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { makeAuth } from '@app/__test__/helpers';

const register = vi.fn();
vi.mock('@app/features/authentication/useAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/features/authentication/useAuth')>()),
  useAuth: () => makeAuth({ register }),
}));

import { CreateUser } from '../CreateUser/CreateUser';

const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Add a user' }));
  await screen.findByLabelText('Username');
};
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

describe('CreateUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is disabled for non-admins', () => {
    render(<CreateUser disabled />);
    expect(screen.getByRole('button', { name: 'Add a user' })).toBeDisabled();
  });

  it('requires a username, a five-character password and a matching confirmation', async () => {
    render(<CreateUser />);
    await open();
    submit();
    expect(await screen.findByText('Please input your username!')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'bob' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'abcd' } });
    submit();
    expect(await screen.findByText('Password must be at least 5 characters long!')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'abcde' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'abcdf' } });
    submit();
    expect(await screen.findByText('The new password that you entered do not match!')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers the user and closes', async () => {
    render(<CreateUser />);
    await open();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'bob' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'abcde' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'abcde' } });
    submit();
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({ username: 'bob', password: 'abcde', password_validate: 'abcde' }),
    );
    await waitFor(() => {
      const wrap = document.querySelector('.ant-modal-wrap') as HTMLElement | null;
      expect(!wrap || wrap.style.display === 'none').toBe(true);
    });
  });
});
