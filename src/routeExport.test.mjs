import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import mammoth from 'mammoth';

test('creates a real Word route with comments, 16pt text and 1.6 line spacing', async () => {
  const { buildRouteDocx } = await import('./routeExport.js');
  const blob = await buildRouteDocx({
    selectedDriver: 'd1', drivers: [{ id: 'd1', name: 'Даня' }], items: [
      { name: 'Пламя мясной ресторан', comment: '  Вход <со двора> & звонок\nпосле 10  ', driverId: 'd1' },
      { name: 'Склад', comment: '  ', driverId: 'd1' },
      { name: 'Чужая точка', comment: 'Не экспортировать', driverId: 'd2' },
    ],
  });
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const buffer = Buffer.from(await blob.arrayBuffer());
  assert.equal(buffer.subarray(0, 2).toString(), 'PK');
  const { value } = await mammoth.extractRawText({ buffer });
  assert.deepEqual(value.trim().split(/\n+/), [
    'Даня:',
    '1. Пламя мясной ресторан (Вход <со двора> & звонок после 10)',
    '2. Склад',
  ]);
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml').async('string');
  const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
  assert.equal(paragraphs.length, 3);
  for (const paragraph of paragraphs) {
    assert.match(paragraph, /<w:sz w:val="32"\s*\/>/); // Word uses half-points.
    const spacing = paragraph.match(/<w:spacing\b[^>]*\/>/)?.[0] || '';
    assert.match(spacing, /w:line="384"/); // 1.6 line spacing (automatic).
    assert.match(spacing, /w:lineRule="auto"/);
    assert.match(spacing, /w:after="0"/);
  }
});
