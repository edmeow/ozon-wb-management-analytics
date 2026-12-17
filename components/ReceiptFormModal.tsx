'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, App, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import 'dayjs/locale/ru';
import { apiFetch } from '@/lib/client-api';
import type { ProductReportItem } from '@/lib/types';

interface ReceiptFormModalProps {
  open: boolean;
  products: ProductReportItem[];
  defaultDate: string;
  onCancel: () => void;
  onSuccess: () => void;
}

interface ReceiptFormValues {
  occurred_at: Dayjs;
  product_id: number;
  quantity: number;
  unit_cost_rub: number;
  receipt_number?: string;
  supplier?: string;
}

export function ReceiptFormModal({
  open,
  products,
  defaultDate,
  onCancel,
  onSuccess,
}: ReceiptFormModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<ReceiptFormValues>();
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
        product_id: undefined,
        quantity: 1,
        unit_cost_rub: undefined,
        receipt_number: '',
        supplier: '',
      });
    }
    prevOpenRef.current = open;
  }, [open, defaultDate, products, form]);

  const handleSubmit = async (values: ReceiptFormValues) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const receiptNumber = values.receipt_number?.trim();
      const supplier = values.supplier?.trim();
      await apiFetch('/api/receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(receiptNumber ? { receipt_number: receiptNumber } : {}),
          ...(supplier ? { supplier } : {}),
          occurred_at: values.occurred_at.format('YYYY-MM-DD'),
          product_id: values.product_id,
          quantity: values.quantity,
          unit_cost_kop: Math.round(values.unit_cost_rub * 100),
        }),
      });
      message.success('Поступление добавлено, показатели пересчитаны');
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
      title="Добавление поступления"
      open={open}
      okText="Добавить поступление"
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
      <Form<ReceiptFormValues>
        form={form}
        name="receipt-form"
        layout="vertical"
        initialValues={{
          occurred_at: dayjs(defaultDate),
          quantity: 1,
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
          label="Дата поступления"
          name="occurred_at"
          rules={[{ required: true, message: 'Укажите дату поступления' }]}
        >
          <DatePicker format="DD.MM.YYYY" style={{ width: '100%' }} />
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
          label="Цена закупки за единицу, ₽"
          name="unit_cost_rub"
          rules={[
            { required: true, message: 'Введите цену закупки за единицу' },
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
          label="Номер поступления"
          name="receipt_number"
          rules={[{ max: 200, message: 'Не более 200 символов' }]}
        >
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          label="Поставщик"
          name="supplier"
          rules={[{ max: 200, message: 'Не более 200 символов' }]}
        >
          <Input maxLength={200} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
