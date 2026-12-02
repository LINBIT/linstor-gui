// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Spin } from 'antd';
import { ApiError, get, unwrap } from '@app/features/requests';
import {
  CONTROLLER_AUTH_REQUIRED_EVENT,
  clearControllerAuthToken,
  getControllerAuthToken,
  isControllerAuthRequiredError,
  setControllerAuthRequired,
  setControllerAuthToken,
} from '@app/utils/controllerAuth';
import { compareVersions } from '@app/utils/version';
import { MIN_API_VERSION } from '@app/hooks';

// The prompt (Card, Form, Typography, Alert…) is lazy: every load passes
// through the gate, but only a session without a valid token sees the prompt.
const ControllerTokenPrompt = lazy(() => import('./ControllerTokenPrompt'));

const TOKEN_AUTH_PROPERTY = 'Auth/TokenAuthenticationEnabled';

/** The controller wants a (valid) token: a 401 reply, or a request held back for lack of one. */
const isAuthFailure = (error: unknown) =>
  isControllerAuthRequiredError(error) || (error instanceof ApiError && error.status === 401);

// The gate blocks the entire app while it probes, and the API client sets no
// timeout at all: a controller that accepts the connection but never answers
// would leave the user on a spinner indefinitely. Individual LINSTOR
// operations can legitimately take minutes, so only these two probes are
// bounded.
//
// On timeout the catch blocks below fall through to `authorized`, which is
// deliberate: the app loads, each page surfaces its own error, and the user
// can still reach Settings to correct the controller host.
const PROBE_TIMEOUT_MS = 8000;

type AuthState = 'checking' | 'authorized' | 'requires_token';

interface ControllerAuthGateProps {
  children: React.ReactNode;
}

const ControllerAuthGate = ({ children }: ControllerAuthGateProps) => {
  const { t } = useTranslation();
  const [state, setState] = useState<AuthState>('checking');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Mirror the latest state into a ref so event handlers can branch on it
  // synchronously (event listeners close over the state value at registration
  // time, but we need the current value to break the auth-required loop).
  const stateRef = useRef<AuthState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Guard against re-entrant verifyAccess calls. Without this, the response
  // interceptor's `emitControllerAuthRequired()` on a 401 triggers
  // handleAuthRequired → verifyAccess → another 401 → another emit → infinite
  // loop, clearing any freshly-submitted token along the way.
  const verifyingRef = useRef(false);

  const verifyAccess = useCallback(
    async ({
      fromSubmit = false,
      promptMessageOverride,
    }: { fromSubmit?: boolean; promptMessageOverride?: string } = {}) => {
      // Don't pile up concurrent verifies: a 401 triggers the response
      // interceptor which dispatches CONTROLLER_AUTH_REQUIRED_EVENT; that
      // listener would otherwise call verifyAccess again mid-flight.
      if (verifyingRef.current) return;
      verifyingRef.current = true;

      try {
        const hadToken = Boolean(getControllerAuthToken());

        setState('checking');
        if (!fromSubmit) {
          setErrorMessage(null);
        }

        // Allow the version probe through even if a previous session left the
        // "auth required" flag set — we want the version + property checks to
        // decide whether the prompt is actually needed.
        setControllerAuthRequired(false);

        const promptForToken = (defaultMessage: string | null) => {
          setControllerAuthRequired(true);
          clearControllerAuthToken();
          setState('requires_token');
          setErrorMessage(promptMessageOverride ?? defaultMessage);
        };

        const invalidTokenMessage =
          fromSubmit || hadToken
            ? 'The controller token is invalid or expired. Enter a valid token to continue.'
            : null;

        // Step 1: probe the controller version. The version endpoint normally
        // does not require auth — a 401 here means the controller demands a
        // token for everything.
        let restApiVersion: string | undefined;
        try {
          const version = await unwrap(
            get('/v1/controller/version', { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) }),
          );
          restApiVersion = version?.rest_api_version;
        } catch (error) {
          if (isAuthFailure(error)) {
            promptForToken(invalidTokenMessage);
            return;
          }
          // Preserve the existing fallback for non-auth failures.
          setState('authorized');
          return;
        }

        // Step 2: token authentication is only meaningful on REST API >= 1.28.0.
        if (!compareVersions(restApiVersion, MIN_API_VERSION.AUTH_TOKENS)) {
          setState('authorized');
          return;
        }

        // Step 3: only require a token when the controller has actually opted
        // into it via Auth/TokenAuthenticationEnabled.
        try {
          const props = await unwrap(
            get('/v1/controller/properties', { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) }),
          );
          const tokenAuthEnabled = props?.[TOKEN_AUTH_PROPERTY] === 'true';

          if (!tokenAuthEnabled) {
            setState('authorized');
            return;
          }

          if (!hadToken) {
            promptForToken(null);
            return;
          }

          setControllerAuthRequired(true);
          setState('authorized');
        } catch (error) {
          if (isAuthFailure(error)) {
            promptForToken(invalidTokenMessage);
            return;
          }
          // Couldn't read properties for non-auth reasons (older controller,
          // network glitch, etc.). Fall back to the existing behavior.
          setState('authorized');
        }
      } finally {
        verifyingRef.current = false;
      }
    },
    [setState],
  );

  useEffect(() => {
    void verifyAccess();
  }, [verifyAccess]);

  useEffect(() => {
    const handleAuthRequired = () => {
      // Only react to mid-session 401s — i.e. when we were already in
      // `authorized`. Otherwise the response interceptor's 401 from the
      // initial version probe would loop back into another verifyAccess,
      // clearing any token the user just submitted along the way.
      if (stateRef.current !== 'authorized') return;
      clearControllerAuthToken();
      void verifyAccess({
        promptMessageOverride: 'Your controller session expired. Enter a valid token to continue.',
      });
    };

    window.addEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, handleAuthRequired);

    return () => {
      window.removeEventListener(CONTROLLER_AUTH_REQUIRED_EVENT, handleAuthRequired);
    };
  }, [verifyAccess]);

  const handleSubmit = async ({ token }: { token: string }) => {
    const trimmedToken = token.trim();

    if (!trimmedToken) {
      return;
    }

    setSubmitting(true);
    setControllerAuthToken(trimmedToken);

    try {
      await verifyAccess({ fromSubmit: true });
    } finally {
      setSubmitting(false);
    }
  };

  if (state === 'authorized') {
    return <>{children}</>;
  }

  // Light markup while checking: this shows on every load.
  const checking = (
    <div className="w-full max-w-[520px] rounded-lg border border-[color:var(--border-subtle)] bg-[var(--bg-page)] shadow-sm py-12 flex flex-col items-center gap-4">
      <Spin size="large" />
      <span className="text-[var(--text-muted)]">{t('settings:controller_auth_checking')}</span>
    </div>
  );

  return (
    <main className="min-h-screen bg-[var(--bg-surface)] flex items-center justify-center px-4">
      {state === 'checking' ? (
        checking
      ) : (
        <Suspense fallback={checking}>
          <ControllerTokenPrompt errorMessage={errorMessage} submitting={submitting} onSubmit={handleSubmit} />
        </Suspense>
      )}
    </main>
  );
};

export default ControllerAuthGate;
