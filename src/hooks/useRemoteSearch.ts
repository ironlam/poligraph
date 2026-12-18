"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

interface RemoteSearchOptions<T> {
  /** Text typed by the reader, as held by the component. */
  query: string;
  /**
   * URL of the request for a query. The component owns its endpoint and its filters: the hook
   * never chooses a data source.
   */
  buildUrl: (query: string) => string;
  /** Applied with the answer of the latest request only. */
  onSuccess: (data: T, query: string) => void;
  /** Network failure or non-2xx answer of the latest request. Never called for a cancellation. */
  onError?: (error: unknown, query: string) => void;
  /** The query fell under `minLength`, or the search was disabled: nothing is pending. */
  onIdle?: () => void;
  debounceMs?: number;
  minLength?: number;
  /** Trim the query before measuring and sending it. */
  trim?: boolean;
  enabled?: boolean;
}

/**
 * Search-as-you-type against one endpoint: debounce, minimum length, and one live request.
 *
 * Each keystroke cancels the request before it, and so does unmounting. A slow answer for
 * "Mar" can therefore never replace the one for "Marseille": only the latest request reaches
 * `onSuccess` or `onError`.
 */
export function useRemoteSearch<T>({
  query,
  buildUrl,
  onSuccess,
  onError,
  onIdle,
  debounceMs = 250,
  minLength = 2,
  trim = false,
  enabled = true,
}: RemoteSearchOptions<T>): { isLoading: boolean } {
  const [isLoading, setIsLoading] = useState(false);
  const sent = trim ? query.trim() : query;
  // The effect follows the URL, not the identity of `buildUrl`: a filter that changes the URL
  // starts a new search, an inline function recreated at each render does not.
  const url = enabled && sent.length >= minLength ? buildUrl(sent) : null;

  const success = useEffectEvent((data: T) => onSuccess(data, sent));
  const failure = useEffectEvent((error: unknown) => onError?.(error, sent));
  const idle = useEffectEvent(() => onIdle?.());

  /* eslint-disable react-hooks/set-state-in-effect -- loading follows the scheduled request */
  useEffect(() => {
    if (url === null) {
      setIsLoading(false);
      idle();
      return;
    }
    setIsLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await fetchJson<T>(url, controller.signal);
        // A response still being decoded when the next keystroke lands is cancelled too.
        if (controller.signal.aborted) return;
        success(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        failure(error);
      }
      setIsLoading(false);
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `query` stays a dependency: a component that drops its suggestions on every keystroke
    // gets them back even when the trimmed text, hence the URL, did not change.
  }, [url, query, debounceMs]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return { isLoading };
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

/**
 * For a search started by a click or a submit, with no debounce: each call cancels the request
 * before it and returns the signal of the new one. Unmounting cancels the last.
 *
 * Pass the signal to `fetch`, and return without touching state once `signal.aborted` is true.
 */
export function useLatestRequest(): () => AbortSignal {
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller.signal;
  }, []);
}
