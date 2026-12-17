import { apiFetch } from '@/lib/client-api';
import type { SaleDetailsResponse } from '@/lib/types';

export interface SaleDetailsStore {
  isPending(saleId: number): boolean;
  load(saleId: number): Promise<SaleDetailsResponse>;
  clear(): void;
}

export function createSaleDetailsStore(): SaleDetailsStore {
  const pending = new Map<number, Promise<SaleDetailsResponse>>();

  return {
    isPending(saleId) {
      return pending.has(saleId);
    },
    load(saleId) {
      const existing = pending.get(saleId);
      if (existing) return existing;

      const promise = apiFetch<SaleDetailsResponse>(`/api/sales/${saleId}/details`).finally(
        () => {
          if (pending.get(saleId) === promise) pending.delete(saleId);
        },
      );
      pending.set(saleId, promise);
      return promise;
    },
    clear() {
      pending.clear();
    },
  };
}
