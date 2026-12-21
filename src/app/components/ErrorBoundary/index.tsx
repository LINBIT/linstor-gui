// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import i18next from 'i18next';

import { logger } from '@app/utils/logger';
import { isChunkLoadError, shouldAutoReloadForChunk } from './chunkError';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this value (e.g. current route) resets a caught error automatically. */
  resetKey?: string;
  /** Override for reload action (primarily for testing). */
  onReload?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

const defaultReload = () => {
  window.location.reload();
};

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logger.error('ErrorBoundary caught an error:', error, errorInfo);

    if (isChunkLoadError(error)) {
      const routeKey =
        this.props.resetKey ?? (typeof window !== 'undefined' ? window.location.hash || window.location.pathname : '');
      if (shouldAutoReloadForChunk(routeKey)) {
        (this.props.onReload ?? defaultReload)();
      }
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  private handleReload = (): void => {
    (this.props.onReload ?? defaultReload)();
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(error);
    const title = chunkError
      ? i18next.t('common:error_boundary_chunk_title', { defaultValue: 'Application updated' })
      : i18next.t('common:error_boundary_title', { defaultValue: 'Something went wrong' });
    const description = chunkError
      ? i18next.t('common:error_boundary_chunk_desc', {
          defaultValue: 'A required page module could not be loaded. Reload the page to fetch the latest version.',
        })
      : i18next.t('common:error_boundary_desc', {
          defaultValue: 'An unexpected error occurred while rendering this view.',
        });
    const retryLabel = i18next.t('common:retry', { defaultValue: 'Retry' });
    const reloadLabel = i18next.t('common:reload_page', { defaultValue: 'Reload page' });

    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-lg rounded border border-(--border-default) bg-(--bg-surface) p-6 text-(--text-primary)"
      >
        <h2 className="m-0 text-lg font-semibold">{title}</h2>
        <p className="mt-2 mb-4 text-sm text-(--text-secondary)">{description}</p>
        {error.message && (
          <pre className="mb-4 max-h-32 overflow-auto rounded bg-(--bg-page) p-3 text-xs text-(--text-secondary)">
            {error.message}
          </pre>
        )}
        <div className="flex flex-wrap gap-3">
          {!chunkError && (
            <button
              type="button"
              onClick={this.handleRetry}
              className="cursor-pointer rounded border-0 bg-(--brand-accent) px-4 py-1.5 text-sm font-medium text-(--text-on-brand)"
            >
              {retryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className={
              chunkError
                ? 'cursor-pointer rounded border-0 bg-(--brand-accent) px-4 py-1.5 text-sm font-medium text-(--text-on-brand)'
                : 'cursor-pointer rounded border border-(--border-default) bg-(--bg-page) px-4 py-1.5 text-sm font-medium text-(--text-primary)'
            }
          >
            {reloadLabel}
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
