import test from 'node:test';
import assert from 'node:assert/strict';
import { countItems, moveByAnchor, normalizePointText, pointCountLabel } from './routeModel.js';
import * as routeModel from './routeModel.js';

test('exports a selected driver with current point order and numbering', () => {
  const state = { selectedDriver: 'd1', drivers: [{ id: 'd1', name: 'Иван' }], items: [
    { name: 'Вторая', driverId: 'd1', comment: 'Вход со двора' },
    { name: 'Чужая', driverId: '' },
    { name: 'Первая', driverId: 'd1' },
  ] };
  assert.equal(routeModel.formatRouteText(state), 'Иван:\n1. Вторая (Вход со двора)\n2. Первая\n');
});

test('exports all drivers as separate numbered blocks, including unassigned points', () => {
  const state = { selectedDriver: '*', drivers: [{ id: 'd1', name: 'Иван' }, { id: 'd2', name: 'Анна' }], items: [
    { name: 'Без водителя', driverId: '' }, { name: 'Склад', driverId: 'd1' }, { name: 'Магазин', driverId: 'd1' },
  ] };
  assert.equal(routeModel.formatRouteText(state), 'Иван:\n1. Склад\n2. Магазин\n\nАнна:\n\nНе назначено:\n1. Без водителя\n');
  assert.equal(routeModel.formatRouteText({ ...state, selectedDriver: '' }), 'Не назначено:\n1. Без водителя\n');
  assert.equal(routeModel.formatRouteText({ ...state, selectedDriver: 'd2' }), 'Анна:\n');
});

test('moves an item after the visible anchor without mutating input', () => {
  const input = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(moveByAnchor(input, 'a', 'c', 'after').map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(input.map((item) => item.id), ['a', 'b', 'c']);
});

test('formats Russian point counts', () => {
  assert.equal(pointCountLabel(1), 'точка');
  assert.equal(pointCountLabel(3), 'точки');
  assert.equal(pointCountLabel(37), 'точек');
});

test('normalizes imported numbering and whitespace', () => {
  assert.equal(normalizePointText('  37.   Магазин  '), 'Магазин');
});

test('imports repeated cafe names as one stop in first-occurrence order', () => {
  const names = [
    '1. Старый город',
    '2. Склад',
    '3. старый   город',
    '4. Старый город',
    '5. Старый город, Ленина 10',
    '  ',
  ];
  const original = [...names];
  assert.deepEqual(routeModel.uniquePointNames(names), ['Старый город', 'Склад', 'Старый город, Ленина 10']);
  assert.deepEqual(names, original);
  assert.deepEqual(routeModel.uniquePointNames([]), []);
});

test('counts all, unassigned, and driver items', () => {
  const items = [{ id: '1', driverId: '' }, { id: '2', driverId: 'd1' }];
  assert.deepEqual(countItems(items, [{ id: 'd1', name: 'А' }]), { all: 2, unassigned: 1, d1: 1 });
});
