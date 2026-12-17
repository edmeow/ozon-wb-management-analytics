'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, App, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import 'dayjs/locale/ru';
import { apiFetch } from '@/lib/client-api';
import type { Marketplace, ProductReportItem } from '@/lib/types';

interface SaleFormModalProps {
  open: boolean;
  products: ProductReportItem[];
  defaultDate: string;
  onCancel: () => void;
  onSuccess: () => void;
}

interface SaleFormValues {
  occurred_at: Dayjs;
  marketplace: Marketplace;
  product_id: number;
  quantity: number;
  unit_price_rub: number;
  sale_number?: string;
  commission_rub?: number | null;
  logistics_rub?: number | null;
  advertising_rub?: number | null;
}

function toKop(value: number | null | undefined): number {
  return Math.round((value ?? 0) * 100);
}

const MARKETPLACE_OPTIONS: { value: Marketplace; label: string }[] = [
  { value: 'ozon', label: 'Ozon' },
  { value: 'wb', label: 'Wildberries' },
];

export function SaleFormModal({
  open,
  products,
  defaultDate,
  onCancel,
  onSuccess,
}: SaleFormModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<SaleFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setError(null);
      form.resetFields();
      form.setFieldsValue({
        occurred_at: dayjs(defaultDate),
        marketplace: undefined,
        product_id: undefined,
        quantity: 1,
        unit_price_rub: undefined,
        sale_number: '',
        commission_rub: 0,
        logistics_rub: 0,
        advertising_rub: 0,
      });
    }
    prevOpenRef.current = open;
  }, [open, defaultDate, products, form]);

  const handleSubmit = async (values: SaleFormValues) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const saleNumber = values.sale_number?.trim();
      await apiFetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marketplace: values.marketplace,
          ...(saleNumber ? { sale_number: saleNumber } : {}),
          occurred_at: values.occurred_at.format('YYYY-MM-DD'),
          product_id: values.product_id,
          quantity: values.quantity,
          unit_price_kop: toKop(values.unit_price_rub),
          expenses: {
            commission_kop: toKop(values.commission_rub),
            logistics_kop: toKop(values.logistics_rub),
            advertising_kop: toKop(values.advertising_rub),
          },
        }),
      });
      message.success('Продажа добавлена, показатели пересчитаны');
      form.resetFields();
      setError(null);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Добавление продажи"
      open={open}
      okText="Добавить продажу"
      cancelText="Отмена"
      confirmLoading={submitting}
      cancelButtonProps={{ disabled: submitting }}
      mask={{ closable: !submitting }}
      forceRender
      width={520}
      onOk={() => form.submit()}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
    >
      <Form<SaleFormValues>
        form={form}
        name="sale-form"
        layout="vertical"
        initialValues={{
          occurred_at: dayjs(defaultDate),
          quantity: 1,
          commission_rub: 0,
          logistics_rub: 0,
          advertising_rub: 0,
        }}
        onFinish={(values) => void handleSubmit(values)}
      >
        {error && (
          <Alert
            type="error"
            showIcon
            description={error}
            style={{ marginBottom: 16 }}
          />
        )}
        <Form.Item
          label="Дата продажи"
          name="occurred_at"
          rules={[{ required: true, message: 'Укажите дату продажи' }]}
        >
          <DatePicker format="DD.MM.YYYY" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          label="Площадка"
          name="marketplace"
          rules={[{ required: true, message: 'Выберите площадку' }]}
        >
          <Select placeholder="Выберите площадку" options={MARKETPLACE_OPTIONS} />
        </Form.Item>
        <Form.Item
          label="Товар"
          name="product_id"
          rules={[{ required: true, message: 'Выберите товар' }]}
        >
          <Select
            placeholder="Выберите товар"
            options={products.map((product) => ({
              value: product.product_id,
              label: `${product.name} (${product.internal_sku})`,
            }))}
          />
        </Form.Item>
        <Form.Item
          label="Количество"
          name="quantity"
          rules={[
            { required: true, message: 'Укажите количество' },
            {
              type: 'number',
              min: 1,
              max: 1_000_000,
              message: 'Количество должно быть целым числом от 1 до 1 000 000',
            },
          ]}
        >
          <InputNumber
            min={1}
            max={1_000_000}
            precision={0}
            step={1}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          label="Цена продажи за единицу, ₽"
          name="unit_price_rub"
          rules={[
            { required: true, message: 'Введите цену продажи за единицу' },
            { type: 'number', min: 0, message: 'Цена не может быть отрицательной' },
          ]}
        >
          <InputNumber
            min={0}
            max={10_000_000}
            step={0.01}
            precision={2}
            decimalSeparator=","
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          label="Номер продажи"
          name="sale_number"
          rules={[{ max: 200, message: 'Не более 200 символов' }]}
        >
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          label="Комиссия, ₽"
          name="commission_rub"
          rules={[{ type: 'number', min: 0, message: 'Сумма не может быть отрицательной' }]}
        >
          <InputNumber
            min={0}
            max={10_000_000}
            step={0.01}
            precision={2}
            decimalSeparator=","
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          label="Логистика, ₽"
          name="logistics_rub"
          rules={[{ type: 'number', min: 0, message: 'Сумма не может быть отрицательной' }]}
        >
          <InputNumber
            min={0}
            max={10_000_000}
            step={0.01}
            precision={2}
            decimalSeparator=","
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          label="Реклама, ₽"
          name="advertising_rub"
          rules={[{ type: 'number', min: 0, message: 'Сумма не может быть отрицательной' }]}
        >
          <InputNumber
            min={0}
            max={10_000_000}
            step={0.01}
            precision={2}
            decimalSeparator=","
            style={{ width: '100%' }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
