// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { captureRenderError } from '@app/testing/console';
import { isChunkLoadError } from '../chunkError';
import { ErrorBoundary } from '../index';

const Boom: React.FC<{ error?: Error | null }> = ({ error }) => {
  if (error) {
    throw error;
  }
  return <div>Recovered content</div>;
};

describe('isChunkLoadError', () => {
  it('recognises chunk/dynamic-import load failures across browsers', () => {
    const named = new Error('chunk 123 failed');
    named.name = 'ChunkLoadError';
    expect(isChunkLoadError(named)).toBe(true);
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/Foo.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Foo.css'))).toBe(true);
  });

  it('does not treat regular errors or non-errors as chunk errors', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError('string error')).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe('ErrorBoundary', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('renders children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <div>Healthy view</div>
      </ErrorBoundary>,
    );
    expect(screen.getByText('Healthy view')).toBeInTheDocument();
  });

  it('catches render errors, shows fallback, and recovers on Retry', () => {
    const consoleError = captureRenderError();
    const onReload = vi.fn();

    let shouldThrow = true;
    const Flaky = () => {
      if (shouldThrow) {
        throw new Error('render boom');
      }
      return <div>Back to normal</div>;
    };

    render(
      <ErrorBoundary onReload={onReload}>
        <Flaky />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('render boom')).toBeInTheDocument();
    expect(onReload).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByText('Back to normal')).toBeInTheDocument();
  });

  it('resets automatically when resetKey changes', () => {
    captureRenderError();
    const { rerender } = render(
      <ErrorBoundary resetKey="/nodes">
        <Boom error={new Error('page crash')} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();

    rerender(
      <ErrorBoundary resetKey="/storage-pools">
        <Boom error={null} />
      </ErrorBoundary>,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Recovered content')).toBeInTheDocument();
  });

  it('auto-reloads once on a stale chunk error, then shows chunk recovery fallback without looping', () => {
    captureRenderError();
    const onReload = vi.fn();
    const chunkErr = new Error('Failed to fetch dynamically imported module: /dist/Nodes-abc123.js');

    const { unmount } = render(
      <ErrorBoundary resetKey="/inventory/nodes" onReload={onReload}>
        <Boom error={chunkErr} />
      </ErrorBoundary>,
    );

    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Application updated')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    unmount();

    // A second failure within the cooldown window must not trigger another automatic reload.
    render(
      <ErrorBoundary resetKey="/inventory/nodes" onReload={onReload}>
        <Boom error={chunkErr} />
      </ErrorBoundary>,
    );
    expect(onReload).toHaveBeenCalledTimes(1);

    // The user can still manually click Reload page.
    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(onReload).toHaveBeenCalledTimes(2);
  });
});
