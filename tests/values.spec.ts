import { expect, test } from '@playwright/test';
import {
  formatDate,
  formatInstantDay,
  formatMoney,
  formatPacks,
  formatQuantity,
  formatUnitPrice,
  lineTotal,
  status,
} from '../src/values';
import { recordAmount, recordTitle, recordVariant } from '../src/record-texts';
import { salesArticle } from '../src/sales-api';

test('exact decimal text keeps every digit in both languages', () => {
  expect(formatMoney('en', '123456789012345678.10')).toBe(
    'EUR\u00a0123,456,789,012,345,678.10',
  );
  expect(formatMoney('de', '12599.78')).toBe('EUR\u00a012.599,78');
  expect(formatQuantity('en', '1234', 'EA')).toBe('1,234\u00a0EA');
  expect(formatQuantity('de', '1234', 'EA')).toBe('1.234\u00a0Stück');
  expect(formatQuantity('de', '2.5', 'KG')).toBe('2,5\u00a0kg');
  const packed = {
    quantity: '2',
    unit: 'CASE',
    piecesPerUnit: '12',
    stockUnit: 'EA',
  };
  expect(formatPacks('de', packed)).toBe('2\u00a0Kartons à 12\u00a0Stück');
  expect(formatPacks('en', packed)).toBe('2\u00a0CASE of 12\u00a0EA');
  expect(formatPacks('de', { ...packed, quantity: '1' })).toBe('1\u00a0Karton');
  expect(
    formatPacks('de', { ...packed, piecesPerUnit: '2.5', stockUnit: 'M' }),
  ).toBe('2\u00a0Kartons à 2,5\u00a0m');
  // A unit the company registered keeps its code.
  expect(formatQuantity('de', '3', 'SYN-DRUM')).toBe('3\u00a0SYN-DRUM');
});

test('a recorded instant shows the day it was for the reader', () => {
  const zone = process.env['TZ'];
  process.env['TZ'] = 'Europe/Berlin';
  try {
    expect(formatInstantDay('en', '2026-12-04T23:30:00Z')).toBe('Dec 5, 2026');
  } finally {
    if (zone === undefined) delete process.env['TZ'];
    else process.env['TZ'] = zone;
  }
});

test('a unit price names its basis only when it is not one piece', () => {
  expect(formatUnitPrice('en', '10.5', '100')).toBe(
    'EUR\u00a010.50 / 100\u00a0EA',
  );
  expect(formatUnitPrice('en', '0.123456')).toBe('EUR\u00a00.123456');
  expect(formatUnitPrice('de', '23.78', '1000')).toBe(
    'EUR\u00a023,78 / 1.000\u00a0Stück',
  );
});

test('a calendar date stays that day and unknown states stay neutral', () => {
  expect(formatDate('en', '2027-01-12')).toBe('Jan 12, 2027');
  expect(status('purchaseOrder', 'partly_received')).toEqual({
    label: 'orderPurchasingPartlyReceived',
    tone: 'neutral',
    icon: 'partial',
  });
  expect(status('salesOrder', 'archived').tone).toBe('neutral');
});

test('owner texts read amounts and the end of a period in the language of the reader', () => {
  const issued = {
    key: 'sales-quotation.version-issued',
    params: {
      version: '2',
      number: 'SQ-00000025',
      valid_until: '2027-02-15T12:00:00Z',
    },
    text: 'Version 2 of quotation SQ-00000025 issued',
  };
  expect(recordTitle('de', issued)).toBe(
    'Version 2 von Angebot SQ-00000025 ausgegeben',
  );
  expect(recordVariant('de', issued, 'detail')).toBe('Gültig bis 15.02.');
  expect(recordAmount('de', '2832.20 EUR')).toBe('2.832,20 EUR');
  expect(recordAmount('en', '2832.20 EUR')).toBe('2,832.20 EUR');
  expect(recordAmount('de', 'Prüfzelle')).toBe('Prüfzelle');
});

test('a free line is listed by its title instead of an empty article number', () => {
  const line = { sku: '', product_revision: null, name: 'Gripper' };
  expect(salesArticle(line, 'directory')).toBe('Gripper');
});

test('a line total is exact and rounded once, half up', () => {
  const each = (amount: string) => ({ amount, per: '1' });
  expect(lineTotal('250', { amount: '23.78', per: '100' }, '10')).toBe('53.51');
  expect(lineTotal('1', each('1.005'), '0')).toBe('1.01');
  expect(lineTotal('3', each('0.1'), '0')).toBe('0.30');
  expect(lineTotal('2.5', each('95'), '12.5')).toBe('207.81');
  expect(lineTotal('4', each('115.00'), '100')).toBe('0.00');
});
