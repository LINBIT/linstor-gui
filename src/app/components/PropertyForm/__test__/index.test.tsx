import React from 'react';
import { describe, test, expect, vi } from 'vitest';
import { act, render, fireEvent, screen, waitFor } from '@testing-library/react';
import PropertyForm, { PropertyFormRef } from '../index';

describe('PropertyForm', () => {
  test('opens and closes modal', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Modal should not be visible initially
    expect(screen.queryByText('Property Editor')).not.toBeInTheDocument();

    // Open the modal
    fireEvent.click(screen.getByText('Open'));
    expect(await screen.findByText('Property Editor')).toBeInTheDocument();

    // Close the modal via Cancel button
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => {
      expect(screen.queryByText('Property Editor')).not.toBeInTheDocument();
    });
  });

  test('adds auxiliary property row', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open the modal and add an auxiliary row
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    // Should render name and value inputs
    expect(screen.getByPlaceholderText('Please input property name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Please input property value')).toBeInTheDocument();
  });

  test('submits auxiliary properties via handleSubmit', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add one auxiliary property
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    fireEvent.change(screen.getByPlaceholderText('Please input property name'), { target: { value: 'foo' } });
    fireEvent.change(screen.getByPlaceholderText('Please input property value'), { target: { value: 'bar' } });

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: { 'Aux/foo': 'bar' },
        delete_props: [],
      });
    });
  });

  test('deletes auxiliary property', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add auxiliary property
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    // Add name and value
    fireEvent.change(screen.getByPlaceholderText('Please input property name'), { target: { value: 'test' } });
    fireEvent.change(screen.getByPlaceholderText('Please input property value'), { target: { value: 'value' } });

    // Delete the auxiliary property
    const deleteButton = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(deleteButton);

    // Property inputs should be removed
    expect(screen.queryByPlaceholderText('Please input property name')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Please input property value')).not.toBeInTheDocument();
  });

  test('adds property from selector', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('Property Editor');

    // Check if property selector is available
    const selector = screen.queryByPlaceholderText('Select a property');
    if (selector) {
      // If there are properties available to add, test adding one
      fireEvent.click(selector);

      // Look for Add button and click it if selector has value
      const addButton = screen.getByText('Add');
      expect(addButton).toBeDisabled(); // Should be disabled when no property selected
    }
  });

  test('handles form submission with initial values', async () => {
    const initialVal = { 'DrbdOptions/auto-promote': 'true', 'Aux/customProp': 'initialValue' };
    const handleSubmit = vi.fn();

    render(
      <PropertyForm type="controller" initialVal={initialVal} handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('Property Editor');

    // Change an auxiliary property value
    const auxValueInput = screen.getByDisplayValue('initialValue');
    fireEvent.change(auxValueInput, { target: { value: 'newValue' } });

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: { 'Aux/customProp': 'newValue' },
        delete_props: [],
      });
    });
  });

  test('handles form reset on modal close', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add auxiliary property
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    // Add values
    fireEvent.change(screen.getByPlaceholderText('Please input property name'), { target: { value: 'temp' } });
    fireEvent.change(screen.getByPlaceholderText('Please input property value'), { target: { value: 'temp' } });

    // Close modal
    fireEvent.click(screen.getByText('Cancel'));

    // Reopen modal - should be reset
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('Property Editor');

    // Should not have the previously added auxiliary property
    expect(screen.queryByDisplayValue('temp')).not.toBeInTheDocument();
  });

  test('validates required fields on form submission', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('Property Editor');

    // Try to submit - should work since controller type typically has no required fields
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalled();
    });
  });

  test('uses ref to open and close modal programmatically', async () => {
    const handleSubmit = vi.fn();
    const TestComponent = () => {
      const ref = React.useRef<PropertyFormRef>(null);

      return (
        <div>
          <button onClick={() => ref.current?.openModal()}>Open Modal</button>
          <button onClick={() => ref.current?.closeModal()}>Close Modal</button>
          <PropertyForm ref={ref} type="controller" handleSubmit={handleSubmit}>
            <span>Click me</span>
          </PropertyForm>
        </div>
      );
    };

    render(<TestComponent />);

    // Modal should not be visible initially
    expect(screen.queryByText('Property Editor')).not.toBeInTheDocument();

    // Open modal using ref
    fireEvent.click(screen.getByText('Open Modal'));
    expect(await screen.findByText('Property Editor')).toBeInTheDocument();

    // Close modal using ref
    fireEvent.click(screen.getByText('Close Modal'));
    await waitFor(() => {
      expect(screen.queryByText('Property Editor')).not.toBeInTheDocument();
    });
  });

  test('handles multiple auxiliary properties', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add multiple auxiliary properties
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));
    fireEvent.click(screen.getByText('Add Auxiliary Property'));

    // Should have two sets of inputs
    const nameInputs = screen.getAllByPlaceholderText('Please input property name');
    const valueInputs = screen.getAllByPlaceholderText('Please input property value');

    expect(nameInputs).toHaveLength(2);
    expect(valueInputs).toHaveLength(2);

    // Fill both properties
    fireEvent.change(nameInputs[0], { target: { value: 'prop1' } });
    fireEvent.change(valueInputs[0], { target: { value: 'value1' } });
    fireEvent.change(nameInputs[1], { target: { value: 'prop2' } });
    fireEvent.change(valueInputs[1], { target: { value: 'value2' } });

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: {
          'Aux/prop1': 'value1',
          'Aux/prop2': 'value2',
        },
        delete_props: [],
      });
    });
  });

  test('skips empty auxiliary properties on submit', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add auxiliary properties
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));
    fireEvent.click(screen.getByText('Add Auxiliary Property'));

    const nameInputs = screen.getAllByPlaceholderText('Please input property name');
    const valueInputs = screen.getAllByPlaceholderText('Please input property value');

    // Fill only the first property, leave second empty
    fireEvent.change(nameInputs[0], { target: { value: 'validProp' } });
    fireEvent.change(valueInputs[0], { target: { value: 'validValue' } });
    // Leave nameInputs[1] and valueInputs[1] empty

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: { 'Aux/validProp': 'validValue' },
        delete_props: [],
      });
    });
  });

  test('handles auxiliary property with partial input', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add auxiliary property
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    // Fill only name but not value
    fireEvent.change(screen.getByPlaceholderText('Please input property name'), {
      target: { value: 'incompleteProp' },
    });
    // Leave value empty

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: {},
        delete_props: [],
      });
    });
  });

  test('updates auxiliary property name and value correctly', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal and add auxiliary property
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(await screen.findByText('Add Auxiliary Property'));

    const nameInput = screen.getByPlaceholderText('Please input property name');
    const valueInput = screen.getByPlaceholderText('Please input property value');

    // Enter initial values
    fireEvent.change(nameInput, { target: { value: 'initial' } });
    fireEvent.change(valueInput, { target: { value: 'value' } });

    // Update the name
    fireEvent.change(nameInput, { target: { value: 'updated' } });

    // Submit form
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: { 'Aux/updated': 'value' },
        delete_props: [],
      });
    });
  });

  test('handles modal destroy on close', async () => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    // Open modal
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('Property Editor');

    // Close modal
    fireEvent.click(screen.getByText('Cancel'));

    await waitFor(() => {
      expect(screen.queryByText('Property Editor')).not.toBeInTheDocument();
    });

    // Reopen should work fine
    fireEvent.click(screen.getByText('Open'));
    expect(await screen.findByText('Property Editor')).toBeInTheDocument();
  });

  test('shows the values it was given, without warnings, before and after opening', async () => {
    const initialVal = { TcpPortAutoRange: '7000-7999', 'Aux/owner': 'team-a' };
    render(
      <PropertyForm type="controller" initialVal={initialVal} handleSubmit={vi.fn()}>
        <button>Open</button>
      </PropertyForm>,
    );
    // Closed: nothing to fill yet. Wait out anything scheduled for the form.
    await new Promise((resolve) => setTimeout(resolve, 100));

    fireEvent.click(screen.getByText('Open'));
    expect(await screen.findByDisplayValue('7000-7999')).toBeInTheDocument();
    expect(screen.getByDisplayValue('team-a')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 100));
  });

  test('opened by clicking, sends only what changed', async () => {
    const initialVal = { TcpPortAutoRange: '7000-7999', 'DrbdOptions/AutoEvictAllowEviction': 'true' };
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" initialVal={initialVal} handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );

    fireEvent.click(screen.getByText('Open'));
    const range = await screen.findByDisplayValue('7000-7999');
    // As a person would: after the dialog has filled in the current values.
    await new Promise((resolve) => setTimeout(resolve, 100));
    fireEvent.change(range, { target: { value: '7000-8999' } });
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() =>
      expect(handleSubmit).toHaveBeenCalledWith({
        override_props: { TcpPortAutoRange: '7000-8999' },
        delete_props: [],
      }),
    );
  });

  // The lists set the clicked object's props and open the dialog in one click handler, so the
  // dialog opens before it has been given the new props.
  describe('opened for one object after another', () => {
    const objects: Record<string, Record<string, string>> = {
      a: { TcpPortAutoRange: '7000-7999', 'Aux/owner': 'team-a' },
      b: { TcpPortAutoRange: '8000-8999', 'Aux/owner': 'team-b' },
      c: { 'Aux/owner': 'team-c' },
    };
    const Host = ({ handleSubmit }: { handleSubmit: () => void }) => {
      const ref = React.useRef<PropertyFormRef>(null);
      const [props, setProps] = React.useState<Record<string, string>>();
      const open = (name: string) => {
        setProps(objects[name]);
        ref.current?.openModal();
      };
      return (
        <>
          <button onClick={() => open('a')}>Open a</button>
          <button onClick={() => open('b')}>Open b</button>
          <button onClick={() => open('c')}>Open c</button>
          <PropertyForm ref={ref} type="controller" initialVal={props} handleSubmit={handleSubmit} />
        </>
      );
    };
    const openA = async () => {
      fireEvent.click(screen.getByText('Open a'));
      await screen.findByDisplayValue('7000-7999');
      fireEvent.click(screen.getByText('Cancel'));
      await waitFor(() => expect(screen.queryByText('Property Editor')).not.toBeInTheDocument());
    };

    test('shows the second object and sends a value it shares with the first', async () => {
      const handleSubmit = vi.fn();
      render(<Host handleSubmit={handleSubmit} />);
      await openA();

      fireEvent.click(screen.getByText('Open b'));
      const range = await screen.findByDisplayValue('8000-8999');
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(range).toHaveValue('8000-8999');
      expect(screen.getByDisplayValue('team-b')).toBeInTheDocument();

      fireEvent.change(range, { target: { value: '7000-7999' } });
      fireEvent.change(screen.getByDisplayValue('team-b'), { target: { value: 'team-a' } });
      fireEvent.click(screen.getByText('Submit'));

      await waitFor(() =>
        expect(handleSubmit).toHaveBeenCalledWith({
          override_props: { TcpPortAutoRange: '7000-7999', 'Aux/owner': 'team-a' },
          delete_props: [],
        }),
      );
    });

    test('adds a property the second object lacks without the value it had on the first', async () => {
      render(<Host handleSubmit={vi.fn()} />);
      await openA();

      fireEvent.click(screen.getByText('Open c'));
      await screen.findByDisplayValue('team-c');
      await new Promise((resolve) => setTimeout(resolve, 100));
      const picker = screen.getAllByRole('combobox')[0];
      fireEvent.mouseDown(picker);
      fireEvent.change(picker, { target: { value: 'TcpPortAutoRange' } });
      await screen.findAllByLabelText('TcpPortAutoRange');
      fireEvent.click(document.querySelector('.ant-select-item-option') as HTMLElement);
      fireEvent.click(screen.getByText('Add'));

      await waitFor(() => expect(document.getElementById('TcpPortAutoRange')).toBeInTheDocument());
      expect(document.getElementById('TcpPortAutoRange')).not.toHaveValue('7000-7999');
    });

    test('sends nothing for the second object when nothing changed', async () => {
      const handleSubmit = vi.fn();
      render(<Host handleSubmit={handleSubmit} />);
      await openA();

      fireEvent.click(screen.getByText('Open b'));
      await screen.findByDisplayValue('8000-8999');
      await new Promise((resolve) => setTimeout(resolve, 100));
      fireEvent.click(screen.getByText('Submit'));

      await waitFor(() => expect(handleSubmit).toHaveBeenCalledWith({ override_props: {}, delete_props: [] }));
    });
  });

  // Some true/false properties read True (the defaults the controller writes when it creates
  // its database), others true.
  test.each([
    ['true', true, 'false'],
    ['True', true, 'false'],
    ['false', false, 'true'],
    ['False', false, 'true'],
  ])('shows a true/false property of %s as ticked: %s, and one click sends %s', async (value, ticked, flipped) => {
    for (const click of [false, true]) {
      const handleSubmit = vi.fn();
      const ref = React.createRef<PropertyFormRef>();
      const { unmount } = render(
        <PropertyForm
          ref={ref}
          type="controller"
          initialVal={{ 'DrbdOptions/AutoEvictAllowEviction': value }}
          handleSubmit={handleSubmit}
        />,
      );
      act(() => ref.current!.openModal());
      const box = await screen.findByRole('checkbox');
      await waitFor(() => expect(box).toHaveProperty('checked', ticked));

      if (click) fireEvent.click(box);
      fireEvent.click(screen.getByText('Submit'));

      await waitFor(() =>
        expect(handleSubmit).toHaveBeenCalledWith({
          override_props: click ? { 'DrbdOptions/AutoEvictAllowEviction': flipped } : {},
          delete_props: [],
        }),
      );
      unmount();
    }
  });

  test.each([
    ['DrbdOptions/AutoEvictAllowEviction', true],
    ['DrbdOptions/ForceInitialSync', false],
  ])('adds %s with its default, ticked: %s, and sends that', async (name, ticked) => {
    const handleSubmit = vi.fn();
    render(
      <PropertyForm type="controller" initialVal={{ 'Aux/owner': 'team-a' }} handleSubmit={handleSubmit}>
        <button>Open</button>
      </PropertyForm>,
    );
    fireEvent.click(screen.getByText('Open'));
    await screen.findByDisplayValue('team-a');
    await new Promise((resolve) => setTimeout(resolve, 100));
    const picker = screen.getAllByRole('combobox')[0];
    fireEvent.mouseDown(picker);
    fireEvent.change(picker, { target: { value: name } });
    await screen.findAllByLabelText(name);
    fireEvent.click(document.querySelector('.ant-select-item-option') as HTMLElement);
    fireEvent.click(screen.getByText('Add'));

    expect(await screen.findByRole('checkbox')).toHaveProperty('checked', ticked);
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() =>
      expect(handleSubmit).toHaveBeenCalledWith({ override_props: { [name]: String(ticked) }, delete_props: [] }),
    );
  });
});
