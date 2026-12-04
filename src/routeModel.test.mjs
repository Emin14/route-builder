import test from 'node:test';
import assert from 'node:assert/strict';
import { countItems, moveByAnchor, normalizePointText, pointCountLabel } from './routeModel.js';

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

test('counts all, unassigned, and driver items', () => {
  const items = [{ id: '1', driverId: '' }, { id: '2', driverId: 'd1' }];
  assert.deepEqual(countItems(items, [{ id: 'd1', name: 'А' }]), { all: 2, unassigned: 1, d1: 1 });
});
