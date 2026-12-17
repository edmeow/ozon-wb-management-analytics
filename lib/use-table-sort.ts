import { useCallback, useState } from 'react';
import type { TableProps } from 'antd';
import type { AnyObject } from 'antd/es/_util/type';
import type { ColumnsType, SortOrder, SorterResult } from 'antd/es/table/interface';

export type TableSortOrders = Record<string, SortOrder>;

export function useTableSort<T extends AnyObject>(initial: TableSortOrders = {}) {
  const [sortOrders, setSortOrders] = useState<TableSortOrders>(initial);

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
  >((_pagination, _filters, sorter) => {
    const list: SorterResult<T>[] = Array.isArray(sorter) ? sorter : [sorter];
    const next: TableSortOrders = {};
    for (const item of list) {
      if (item && item.columnKey != null && item.order) {
        next[String(item.columnKey)] = item.order;
      }
    }
    setSortOrders(next);
  }, []);

  return { applySortOrders, handleTableChange };
}
