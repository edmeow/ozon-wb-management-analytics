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
  quantity: string;
  unit_price_rub: string;
  sale_number?: string;
  commission_rub?: string | null;
  logistics_rub?: string | null;
  advertising_rub?: string | null;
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
        quantity: '1',
        unit_price_rub: undefined,
        sale_number: '',
        commission_rub: '0',
        logistics_rub: '0',
        advertising_rub: '0',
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
          quantity: quantityToNumber(values.quantity),
          unit_price_kop: moneyToKop(values.unit_price_rub, true),
          expenses: {
            commission_kop: moneyToKop(values.commission_rub, false),
            logistics_kop: moneyToKop(values.logistics_rub, false),
            advertising_kop: moneyToKop(values.advertising_rub, false),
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
      className="expim-modal"
      title={
        <span className="expim-modal-title">
          <span className="expim-modal-title__main">Добавление продажи</span>
          <span className="expim-modal-title__hint">
            Товар, цена и расходы по продаже
          </span>
        </span>
      }
      open={open}
      okText="Добавить продажу"
      cancelText="Отмена"
      confirmLoading={submitting}
      cancelButtonProps={{ disabled: submitting }}
      mask={{ closable: !submitting }}
      forceRender
      width={680}
      onOk={() => form.submit()}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
    >
      <Form<SaleFormValues>
        form={form}
        name="sale-form"
        className="expim-form"
        layout="vertical"
        initialValues={{
          occurred_at: dayjs(defaultDate),
          quantity: '1',
          commission_rub: '0',
          logistics_rub: '0',
          advertising_rub: '0',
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
          <div className="expim-form-section-label">Товар и цена</div>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Дата продажи"
                name="occurred_at"
                rules={[{ required: true, message: 'Укажите дату продажи' }]}
              >
                <DatePicker format="DD.MM.YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Площадка"
                name="marketplace"
                rules={[{ required: true, message: 'Выберите площадку' }]}
              >
                <Select placeholder="Выберите площадку" options={MARKETPLACE_OPTIONS} />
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
                label="Цена продажи за единицу, ₽"
                name="unit_price_rub"
                extra="Дробную часть можно ввести через запятую: 12,34"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: 'Введите цену продажи за единицу',
                  },
                  { validator: moneyValidator(true) },
                ]}
              >
                <Input inputMode="decimal" suffix="₽" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Номер продажи"
                name="sale_number"
                rules={[{ max: 200, message: 'Не более 200 символов' }]}
              >
                <Input maxLength={200} />
              </Form.Item>
            </Col>
          </Row>
        </div>

        <div className="expim-form-section">
          <div className="expim-form-section-label">Расходы</div>
          <div className="expim-form-hint">
            Суммы можно вводить с запятой; пустое поле считается нулём.
          </div>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item
                label="Комиссия, ₽"
                name="commission_rub"
                rules={[{ validator: moneyValidator(false) }]}
              >
                <Input inputMode="decimal" suffix="₽" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                label="Логистика, ₽"
                name="logistics_rub"
                rules={[{ validator: moneyValidator(false) }]}
              >
                <Input inputMode="decimal" suffix="₽" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                label="Реклама, ₽"
                name="advertising_rub"
                rules={[{ validator: moneyValidator(false) }]}
              >
                <Input inputMode="decimal" suffix="₽" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </div>
      </Form>
    </Modal>
  );
}
