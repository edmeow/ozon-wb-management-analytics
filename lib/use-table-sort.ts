import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { TableProps } from 'antd';
import type { AnyObject } from 'antd/es/_util/type';
import type { ColumnsType, SorterResult } from 'antd/es/table/interface';
import {
  useDashboardUiStore,
  type TableSortOrders,
} from '@/lib/dashboard-ui-store';

export type { TableSortOrders } from '@/lib/dashboard-ui-store';

const noopSubscribe = () => () => {};

export function useTableSort<T extends AnyObject>(
  initial: TableSortOrders = {},
  tableId?: string,
) {
  const store = useDashboardUiStore();
  const [localOrders, setLocalOrders] = useState<TableSortOrders>(initial);
  const initialRef = useRef(initial);

  const subscribe = useCallback(
    (listener: () => void) =>
      store && tableId ? store.subscribe(listener) : noopSubscribe(),
    [store, tableId],
  );
  const getSnapshot = useCallback(
    () => (store && tableId ? store.getTableSort(tableId) : undefined),
    [store, tableId],
  );
  const storedOrders = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const sortOrders =
    store && tableId ? (storedOrders ?? initialRef.current) : localOrders;

  const updateOrders = useCallback(
    (orders: TableSortOrders) => {
      if (store && tableId) {
        store.setTableSort(tableId, orders);
      } else {
        setLocalOrders(orders);
      }
    },
    [store, tableId],
  );

  const applySortOrders = useCallback(
    (columns: ColumnsType<T>) =>
      columns.map((column) =>
        column.sorter
          ? { ...column, sortOrder: sortOrders[String(column.key)] ?? null }
          : column,
      ),
    [sortOrders],
  );

  const handleTableChange = useCallback<
    NonNullable<TableProps<T>['onChange']>
  >(
    (_pagination, _filters, sorter) => {
      const list: SorterResult<T>[] = Array.isArray(sorter) ? sorter : [sorter];
      const next: TableSortOrders = {};
      for (const item of list) {
        if (item && item.columnKey != null && item.order) {
          next[String(item.columnKey)] = item.order;
        }
      }
      updateOrders(next);
    },
    [updateOrders],
  );

  return { applySortOrders, handleTableChange };
}
