import { apiFetch } from '@/lib/client-api';
import type { SaleDetailsResponse } from '@/lib/types';

export interface SaleDetailsStore {
  getCached(saleId: number): SaleDetailsResponse | undefined;
  isPending(saleId: number): boolean;
  load(saleId: number): Promise<SaleDetailsResponse>;
  clear(): void;
}

export function createSaleDetailsStore(): SaleDetailsStore {
  let version = 0;
  const cache = new Map<number, SaleDetailsResponse>();
  const pending = new Map<number, Promise<SaleDetailsResponse>>();

  return {
    getCached(saleId) {
      return cache.get(saleId);
    },
    isPending(saleId) {
      return pending.has(saleId);
    },
    load(saleId) {
      const cached = cache.get(saleId);
      if (cached) return Promise.resolve(cached);

      const existing = pending.get(saleId);
      if (existing) return existing;

      const requestVersion = version;
      const promise = apiFetch<SaleDetailsResponse>(`/api/sales/${saleId}/details`)
        .then((data) => {
          if (requestVersion === version) cache.set(saleId, data);
          return data;
        })
        .finally(() => {
          if (requestVersion === version) pending.delete(saleId);
        });
      pending.set(saleId, promise);
      return promise;
    },
    clear() {
      version += 1;
      cache.clear();
      pending.clear();
    },
  };
}
