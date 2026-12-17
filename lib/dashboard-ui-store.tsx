'use client';

import { createContext, useContext } from 'react';
import type { Key } from 'react';
import type { SortOrder } from 'antd/es/table/interface';
import type { SaleDetailsResponse } from '@/lib/types';

export type TableSortOrders = Record<string, SortOrder>;

export interface SalesTableUiState {
  expandedRowKeys: readonly Key[];
  detailsCache: Record<number, SaleDetailsResponse>;
  detailsLoading: Record<number, boolean>;
  detailsErrors: Record<number, string>;
  activeDetailsId: number | null;
}

export const EMPTY_SALES_TABLE_UI: SalesTableUiState = {
  expandedRowKeys: [],
  detailsCache: {},
  detailsLoading: {},
  detailsErrors: {},
  activeDetailsId: null,
};

export interface DashboardUiStore {
  subscribe: (listener: () => void) => () => void;
  getTableSort: (tableId: string) => TableSortOrders | undefined;
  setTableSort: (tableId: string, orders: TableSortOrders) => void;
  getSalesTableState: () => SalesTableUiState;
  getSalesViewVersion: () => number;
  setSalesTableState: (updater: (prev: SalesTableUiState) => SalesTableUiState) => void;
  resetSalesTableView: () => void;
}

export function createDashboardUiStore(): DashboardUiStore {
  let tableSorts: Record<string, TableSortOrders> = {};
  let salesTableState: SalesTableUiState = EMPTY_SALES_TABLE_UI;
  let salesViewVersion = 0;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getTableSort(tableId) {
      return tableSorts[tableId];
    },
    setTableSort(tableId, orders) {
      tableSorts = { ...tableSorts, [tableId]: orders };
      emit();
    },
    getSalesTableState() {
      return salesTableState;
    },
    getSalesViewVersion() {
      return salesViewVersion;
    },
    setSalesTableState(updater) {
      salesTableState = updater(salesTableState);
      emit();
    },
    resetSalesTableView() {
      salesViewVersion += 1;
      salesTableState = EMPTY_SALES_TABLE_UI;
      emit();
    },
  };
}

export const DashboardUiStoreContext = createContext<DashboardUiStore | null>(null);

export function useDashboardUiStore(): DashboardUiStore | null {
  return useContext(DashboardUiStoreContext);
}
