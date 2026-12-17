'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, App, Col, DatePicker, Form, Input, Modal, Row, Select } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import 'dayjs/locale/ru';
import { apiFetch } from '@/lib/client-api';
import {
  moneyToKop,
  moneyValidator,
  quantityToNumber,
  quantityValidator,
} from '@/lib/form-validation';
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
  quantity: string;
  unit_cost_rub: string;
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
        quantity: '1',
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
          quantity: quantityToNumber(values.quantity),
          unit_cost_kop: moneyToKop(values.unit_cost_rub, true),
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
      className="expim-modal"
      title={
        <span className="expim-modal-title">
          <span className="expim-modal-title__main">Добавление поступления</span>
          <span className="expim-modal-title__hint">
            Товар, количество и цена закупки
          </span>
        </span>
      }
      open={open}
      okText="Добавить поступление"
      cancelText="Отмена"
      confirmLoading={submitting}
      cancelButtonProps={{ disabled: submitting }}
      mask={{ closable: !submitting }}
      forceRender
      width={640}
      onOk={() => form.submit()}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
    >
      <Form<ReceiptFormValues>
        form={form}
        name="receipt-form"
        className="expim-form"
        layout="vertical"
        initialValues={{
          occurred_at: dayjs(defaultDate),
          quantity: '1',
        }}
        onFinish={(values) => void handleSubmit(values)}
      >
        {error && (
          <Alert
            className="expim-form-error"
            type="error"
            showIcon
            description={error}
            style={{ marginBottom: 16 }}
          />
        )}

        <div className="expim-form-section">
          <div className="expim-form-section-label">Товар и количество</div>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Дата поступления"
                name="occurred_at"
                rules={[{ required: true, message: 'Укажите дату поступления' }]}
              >
                <DatePicker format="DD.MM.YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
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
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Количество"
                name="quantity"
                rules={[
                  { required: true, whitespace: true, message: 'Укажите количество' },
                  { validator: quantityValidator },
                ]}
              >
                <Input inputMode="numeric" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Цена закупки за единицу, ₽"
                name="unit_cost_rub"
                extra="Дробную часть можно ввести через запятую: 12,34"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: 'Введите цену закупки за единицу',
                  },
                  { validator: moneyValidator(true) },
                ]}
              >
                <Input inputMode="decimal" suffix="₽" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </div>

        <div className="expim-form-section">
          <div className="expim-form-section-label">Документ</div>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Номер поступления"
                name="receipt_number"
                rules={[{ max: 200, message: 'Не более 200 символов' }]}
              >
                <Input maxLength={200} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Поставщик"
                name="supplier"
                rules={[{ max: 200, message: 'Не более 200 символов' }]}
              >
                <Input maxLength={200} />
              </Form.Item>
            </Col>
          </Row>
        </div>
      </Form>
    </Modal>
  );
}
