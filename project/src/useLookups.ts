import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { Lookups } from './types';

const EMPTY: Lookups = { domains: [], funders: ['NA'], partners: [], delay_reasons: [] };

// Dropdown lists (domains, funders, partners, delay reasons) come from the backend: GET /api/lookups.
// Anyone (Admin or Project Manager) can add a new option; it is saved when the project is saved,
// or straight away with add().
export function useLookups(enabled = true) {
  const [lookups, setLookups] = useState<Lookups>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await api.lookups.get();
      setLookups({
        domains: res.domains ?? [],
        funders: res.funders?.length ? res.funders : ['NA'],
        partners: res.partners ?? [],
        delay_reasons: res.delay_reasons ?? [],
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { lookups, loading, failed, reload };
}
