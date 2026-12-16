import { useEffect, useRef, useState } from 'react';
import { apiMessage, apiRequest } from '../auth/auth-api';

export function useAdminCommerceList<T extends { id: string }>(path: string) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    const current = ++request.current;
    setItems([]);
    setCursor(null);
    setError('');
    setLoading(true);
    setLoadingMore(false);
    void apiRequest<{ items: T[] }>(path)
      .then(({ data, meta }) => {
        if (request.current !== current) return;
        setItems(data.items);
        setCursor(meta.nextCursor ?? null);
      })
      .catch((cause: unknown) => {
        if (request.current === current) setError(apiMessage(cause));
      })
      .finally(() => {
        if (request.current === current) setLoading(false);
      });
    return () => {
      request.current++;
    };
  }, [path, revision]);

  async function loadMore() {
    if (!cursor || loading || loadingMore) return;
    const current = request.current;
    setLoadingMore(true);
    setError('');
    try {
      const separator = path.includes('?') ? '&' : '?';
      const { data, meta } = await apiRequest<{ items: T[] }>(
        `${path}${separator}cursor=${encodeURIComponent(cursor)}`,
      );
      if (request.current !== current) return;
      setItems((previous) => {
        const ids = new Set(previous.map(({ id }) => id));
        return [...previous, ...data.items.filter(({ id }) => !ids.has(id))];
      });
      setCursor(meta.nextCursor ?? null);
    } catch (cause) {
      if (request.current === current) setError(apiMessage(cause));
    } finally {
      if (request.current === current) setLoadingMore(false);
    }
  }

  return {
    items,
    setItems,
    cursor,
    loading,
    loadingMore,
    error,
    loadMore,
    refresh: () => setRevision((value) => value + 1),
  };
}
