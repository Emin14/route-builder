export function formatRouteText({ items, drivers, selectedDriver }) {
  if (selectedDriver === '*') {
    const groups = drivers.map((driver) => driver.id);
    if (items.some((item) => !item.driverId) || !groups.length) groups.push('');
    return groups.map((driverId) => formatRouteText({ items, drivers, selectedDriver: driverId })).join('\n');
  }
  const name = drivers.find((driver) => driver.id === selectedDriver)?.name || 'Не назначено';
  const points = items.filter((item) => item.driverId === selectedDriver);
  return [`${name}:`, ...points.map((item, index) => {
    const comment = item.comment?.trim();
    return `${index + 1}. ${item.name}${comment ? ` (${comment.replace(/\s+/g, ' ')})` : ''}`;
  })].join('\n') + '\n';
}

export function pointCountLabel(count) {
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return 'точка';
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return 'точки';
  return 'точек';
}

export function moveByAnchor(items, sourceId, anchorId, place = 'after') {
  if (!anchorId || sourceId === anchorId) return items;
  const sourceIndex = items.findIndex((item) => item.id === sourceId);
  const anchorIndex = items.findIndex((item) => item.id === anchorId);
  if (sourceIndex < 0 || anchorIndex < 0) return items;
  const next = [...items];
  const [source] = next.splice(sourceIndex, 1);
  let insertAt = next.findIndex((item) => item.id === anchorId);
  if (place === 'after') insertAt += 1;
  next.splice(insertAt, 0, source);
  return next;
}

export function normalizePointText(value) {
  return value.replace(/\s+/g, ' ').replace(/^\s*(?:\d+\s*[.)]|[-–—•*])\s*/u, '').trim();
}

export function uniquePointNames(values) {
  const seen = new Set();
  const names = [];
  for (const value of values) {
    const name = normalizePointText(value);
    const key = name.toLocaleLowerCase('ru');
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function countItems(items, drivers) {
  const counts = { all: items.length, unassigned: items.filter((item) => !item.driverId).length };
  drivers.forEach((driver) => { counts[driver.id] = items.filter((item) => item.driverId === driver.id).length; });
  return counts;
}
