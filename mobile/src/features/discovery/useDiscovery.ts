import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api';
import { DiscoveryPage, getDiscovery, getDiscoveryAvailability } from './data';

export function useDiscovery(token?: string) {
  const [data, setData] = useState<DiscoveryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [error, setError] = useState<{
    message: string;
    limited: boolean;
  } | null>(null);
  const active = useRef<{
    key: string;
    controller: AbortController;
    timer?: ReturnType<typeof setTimeout>;
  } | null>(null);
  const completed = useRef('');
  const completedAt = useRef(0);

  const cancel = useCallback(() => {
    if (active.current?.timer) clearTimeout(active.current.timer);
    active.current?.controller.abort();
    active.current = null;
  }, []);

  const clear = useCallback(() => {
    cancel();
    completed.current = '';
    setData(null);
    setError(null);
    setLoading(false);
    setCheckingAvailability(false);
  }, [cancel]);

  useEffect(() => {
    clear();
    return cancel;
  }, [cancel, clear, token]);

  const load = useCallback(
    async (query: string, page = 1, force = false) => {
      const key = JSON.stringify([query, page, token]);
      if (
        active.current?.key === key ||
        (!force &&
          completed.current === key &&
          Date.now() - completedAt.current < 750)
      )
        return;
      cancel();
      const controller = new AbortController();
      let receivedResults = false;
      active.current = { key, controller };
      const timer = setTimeout(() => {
        if (active.current?.controller !== controller) return;
        cancel();
        setLoading(false);
        setCheckingAvailability(false);
        if (!receivedResults) {
          setError({
            message: 'Search took too long. Please try again.',
            limited: false,
          });
        }
      }, 35000);
      active.current.timer = timer;
      setLoading(true);
      setError(null);
      setData(null);
      try {
        const result = await getDiscovery(
          query,
          page,
          controller.signal,
          token,
        );
        if (
          controller.signal.aborted ||
          active.current?.controller !== controller
        )
          return;
        completed.current = key;
        receivedResults = true;
        completedAt.current = Date.now();
        setData(result);
        setLoading(false);
        setCheckingAvailability(true);
        try {
          const copies = await getDiscoveryAvailability(
            query,
            page,
            controller.signal,
            token,
          );
          if (
            !controller.signal.aborted &&
            active.current?.controller === controller
          ) {
            const byId = new Map(
              copies.results.map(item => [item.id, item.availability]),
            );
            setData({
              ...result,
              results: result.results.map(item => ({
                ...item,
                availability: byId.get(item.id) || item.availability,
              })),
            });
          }
        } catch {
          // Copy-status failures must not hide otherwise valid search cards.
        }
      } catch (cause) {
        if (
          controller.signal.aborted ||
          active.current?.controller !== controller
        )
          return;
        completed.current = '';
        setError({
          message:
            cause instanceof Error
              ? cause.message
              : 'Discovery search is temporarily unavailable. Please try again.',
          limited: cause instanceof ApiError && cause.status === 429,
        });
      } finally {
        clearTimeout(timer);
        if (active.current?.controller === controller) {
          active.current = null;
          setLoading(false);
          setCheckingAvailability(false);
        }
      }
    },
    [cancel, token],
  );

  return { data, loading, checkingAvailability, error, load, clear };
}
