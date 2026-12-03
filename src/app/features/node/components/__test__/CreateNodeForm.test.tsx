// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CreateNodeForm } from '../CreateNodeForm';
import { createNode, getNodes, updateNetwork, updateNode } from '../../api';

const hoisted = vi.hoisted(() => ({ navigate: vi.fn(), params: { node: undefined as string | undefined } }));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => hoisted.navigate,
  useParams: () => hoisted.params,
}));

vi.mock('../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api')>()),
  getNodes: vi.fn(),
  createNode: vi.fn(),
  updateNode: vi.fn(),
  updateNetwork: vi.fn(),
}));

const ok = { data: [{ ret_code: 1, message: 'ok' }] };
const failed = { data: [{ ret_code: -1, message: 'nope' }] };

const existingNode = {
  name: 'gui01',
  type: 'SATELLITE',
  net_interfaces: [
    { name: 'default', address: '10.0.0.1', satellite_port: 3366, is_active: true },
    { name: 'backup', address: '10.0.1.1', satellite_port: 3367, is_active: false },
  ],
};

const renderForm = (editing = false) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CreateNodeForm editing={editing} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const field = (label: string) => screen.getByLabelText(new RegExp(label));
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

const fillCreateForm = () => {
  fireEvent.change(field('^Name$'), { target: { value: 'gui04' } });
  fireEvent.change(field('^IP$'), { target: { value: '10.0.0.4' } });
};

describe('CreateNodeForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.params.node = undefined;
    vi.mocked(getNodes).mockResolvedValue({ data: [existingNode] } as never);
    vi.mocked(createNode).mockResolvedValue(ok as never);
    vi.mocked(updateNode).mockResolvedValue(ok as never);
    vi.mocked(updateNetwork).mockResolvedValue(ok as never);
  });

  it('opens on the usual defaults for a new node', () => {
    renderForm();

    expect(field('^Name$')).toHaveValue('');
    expect(field('^Name$')).toBeEnabled();
    expect(field('^Port$')).toHaveValue(3366);
    expect(screen.getByTitle('Satellite')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Plain' })).toBeChecked();
  });

  it('creates a node with a single active PLAIN interface', async () => {
    renderForm();
    fillCreateForm();
    submit();

    await waitFor(() =>
      expect(createNode).toHaveBeenCalledWith({
        name: 'gui04',
        type: 'Satellite',
        net_interfaces: [
          {
            name: 'default',
            address: '10.0.0.4',
            satellite_port: 3366,
            satellite_encryption_type: 'PLAIN',
            is_active: true,
          },
        ],
      }),
    );
    await waitFor(() => expect(hoisted.navigate).toHaveBeenCalledWith(-1));
  });

  it('stays on the form with what was typed when the controller refuses the node', async () => {
    // openapi-fetch resolves an error reply rather than rejecting.
    vi.mocked(createNode).mockResolvedValue({
      error: [{ ret_code: -1, message: 'name taken' }],
      response: new Response(null, { status: 500 }),
    } as never);
    renderForm();
    fillCreateForm();
    submit();

    await waitFor(() => expect(createNode).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Submit' })).not.toHaveClass('ant-btn-loading'));
    expect(hoisted.navigate).not.toHaveBeenCalled();
    expect(field('^Name$')).toHaveValue('gui04');
  });

  it('sends the node type that was picked', async () => {
    const { container } = renderForm();
    fillCreateForm();

    fireEvent.mouseDown(container.querySelector('.ant-select') as HTMLElement);
    fireEvent.click(await screen.findByTitle('Combined'));
    submit();

    await waitFor(() => expect(createNode).toHaveBeenCalledWith(expect.objectContaining({ type: 'Combined' })));
  });

  it('refuses to submit without a name or an address', async () => {
    renderForm();
    submit();

    expect(await screen.findByText('Node name is required!')).toBeInTheDocument();
    expect(screen.getByText('IP address is required!')).toBeInTheDocument();
    expect(createNode).not.toHaveBeenCalled();
  });

  it('refuses an address that is not an IP and a port outside the range', async () => {
    renderForm();
    fireEvent.change(field('^Name$'), { target: { value: 'gui04' } });
    fireEvent.change(field('^IP$'), { target: { value: 'not-an-ip' } });
    fireEvent.change(field('^Port$'), { target: { value: '70000' } });
    submit();

    expect(await screen.findByText('Please input valid IP address')).toBeInTheDocument();
    expect(screen.getByText('Please input valid port, 0-65535')).toBeInTheDocument();
    expect(createNode).not.toHaveBeenCalled();
  });

  it('goes back without creating anything on cancel', () => {
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(hoisted.navigate).toHaveBeenCalledWith(-1);
    expect(createNode).not.toHaveBeenCalled();
  });

  it('shows the shape of the form, not an empty one, while the node under edit loads', () => {
    hoisted.params.node = 'gui01';
    vi.mocked(getNodes).mockReturnValue(new Promise(() => undefined) as never);
    const { container } = renderForm(true);

    expect(container.querySelector('[aria-busy="true"] .ant-skeleton')).not.toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
  });

  it('opens a new node form at once, while the cluster nodes still load', () => {
    vi.mocked(getNodes).mockReturnValue(new Promise(() => undefined) as never);
    renderForm();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
    expect(getNodes).toHaveBeenCalledWith(undefined);
  });

  describe('connection type', () => {
    const sslNode = (name: string) => ({
      name,
      type: 'SATELLITE',
      net_interfaces: [
        {
          name: 'default',
          address: '10.0.0.2',
          satellite_port: 3367,
          satellite_encryption_type: 'SSL',
          is_active: true,
        },
      ],
    });

    it('creates an SSL connection on 3367 in a cluster whose nodes use SSL', async () => {
      vi.mocked(getNodes).mockResolvedValue({ data: [sslNode('gui01'), sslNode('gui02')] } as never);
      renderForm();
      await waitFor(() => expect(screen.getByRole('radio', { name: 'SSL' })).toBeChecked());
      expect(field('^Port$')).toHaveValue(3367);

      fillCreateForm();
      submit();

      await waitFor(() => expect(createNode).toHaveBeenCalled());
      expect(vi.mocked(createNode).mock.calls[0][0].net_interfaces).toEqual([
        {
          name: 'default',
          address: '10.0.0.4',
          satellite_port: 3367,
          satellite_encryption_type: 'SSL',
          is_active: true,
        },
      ]);
    });

    it('stays PLAIN when most nodes use PLAIN', async () => {
      vi.mocked(getNodes).mockResolvedValue({
        data: [
          sslNode('gui01'),
          {
            ...existingNode,
            net_interfaces: [{ ...existingNode.net_interfaces[0], satellite_encryption_type: 'PLAIN' }],
          },
          {
            ...existingNode,
            name: 'gui03',
            net_interfaces: [{ ...existingNode.net_interfaces[0], satellite_encryption_type: 'PLAIN' }],
          },
        ],
      } as never);
      renderForm();
      await waitFor(() => expect(getNodes).toHaveBeenCalled());

      expect(screen.getByRole('radio', { name: 'Plain' })).toBeChecked();
      expect(field('^Port$')).toHaveValue(3366);
    });

    it('moves the port with the connection type, but keeps a port that was typed', async () => {
      renderForm();
      fireEvent.click(screen.getByRole('radio', { name: 'SSL' }));
      expect(field('^Port$')).toHaveValue(3367);
      fireEvent.click(screen.getByRole('radio', { name: 'Plain' }));
      expect(field('^Port$')).toHaveValue(3366);

      fireEvent.change(field('^Port$'), { target: { value: '4000' } });
      fireEvent.click(screen.getByRole('radio', { name: 'SSL' }));
      expect(field('^Port$')).toHaveValue(4000);
    });

    it('keeps what the user picked when the cluster nodes arrive later', async () => {
      let answer: (v: unknown) => void = () => undefined;
      vi.mocked(getNodes).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
      renderForm();
      fireEvent.click(screen.getByRole('radio', { name: 'Plain' }));
      fireEvent.click(screen.getByRole('radio', { name: 'SSL' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Plain' }));

      answer({ data: [sslNode('gui01')] });
      await waitFor(() => expect(getNodes).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByRole('radio', { name: 'Plain' })).toBeChecked();
    });

    it("edits the connection type of the node's active interface", async () => {
      hoisted.params.node = 'gui01';
      vi.mocked(getNodes).mockResolvedValue({ data: [sslNode('gui01')] } as never);
      renderForm(true);
      await waitFor(() => expect(screen.getByRole('radio', { name: 'SSL' })).toBeChecked());
      expect(field('^Port$')).toHaveValue(3367);

      fireEvent.click(screen.getByRole('radio', { name: 'Plain' }));
      submit();

      await waitFor(() => expect(updateNetwork).toHaveBeenCalled());
      expect(vi.mocked(updateNetwork).mock.calls[0][0].body).toMatchObject({
        satellite_encryption_type: 'PLAIN',
        satellite_port: 3366,
      });
    });
  });

  it('loads the node under edit and locks its name', async () => {
    hoisted.params.node = 'gui01';
    renderForm(true);

    await waitFor(() => expect(field('^Name$')).toHaveValue('gui01'));
    expect(getNodes).toHaveBeenCalledWith({ nodes: ['gui01'] });
    // Renaming a node is not something the controller supports.
    expect(field('^Name$')).toBeDisabled();
    expect(field('^IP$')).toHaveValue('10.0.0.1');
    expect(field('^Port$')).toHaveValue(3366);
    // The API answers SATELLITE; the select offers Satellite.
    expect(screen.getByTitle('Satellite')).toBeInTheDocument();
  });

  it('updates the active interface and the node type together', async () => {
    hoisted.params.node = 'gui01';
    renderForm(true);
    await waitFor(() => expect(field('^IP$')).toHaveValue('10.0.0.1'));

    fireEvent.change(field('^IP$'), { target: { value: '10.0.0.9' } });
    submit();

    await waitFor(() =>
      expect(updateNetwork).toHaveBeenCalledWith({
        node: 'gui01',
        // The inactive "backup" interface is left alone.
        netinterface: 'default',
        body: {
          name: 'default',
          address: '10.0.0.9',
          satellite_port: 3366,
          satellite_encryption_type: 'PLAIN',
          is_active: true,
        },
      }),
    );
    expect(updateNode).toHaveBeenCalledWith({ node: 'gui01', body: { node_type: 'Satellite' } });
    await waitFor(() => expect(hoisted.navigate).toHaveBeenCalledWith(-1));
    expect(createNode).not.toHaveBeenCalled();
  });

  it('stays on the form when the update is rejected', async () => {
    hoisted.params.node = 'gui01';
    vi.mocked(updateNode).mockResolvedValue(failed as never);
    renderForm(true);
    await waitFor(() => expect(field('^IP$')).toHaveValue('10.0.0.1'));

    submit();

    await waitFor(() => expect(updateNode).toHaveBeenCalled());
    expect(hoisted.navigate).not.toHaveBeenCalled();
  });

  it('stays on the form when the interface update is rejected', async () => {
    hoisted.params.node = 'gui01';
    vi.mocked(updateNetwork).mockResolvedValue(failed as never);
    renderForm(true);
    await waitFor(() => expect(field('^IP$')).toHaveValue('10.0.0.1'));

    submit();

    await waitFor(() => expect(updateNetwork).toHaveBeenCalled());
    expect(hoisted.navigate).not.toHaveBeenCalled();
  });
});
