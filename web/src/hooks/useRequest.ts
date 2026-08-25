import { useState } from 'react';

export function useRequest<T>() {
  const [data, setData] = useState<T>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(request: () => Promise<T>) {
    setBusy(true);
    setData(undefined);
    setError('');
    try {
      setData(await request());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return { data, busy, error, run };
}
