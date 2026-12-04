import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as mammoth from 'mammoth/mammoth.browser';

const STORAGE_KEY = 'route-builder-state-v1';

function cleanPoint(value) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/^\s*(?:\d+\s*[.)]|[-–—•*])\s*/u, '')
    .trim();
}

function readStoredState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored?.items && Array.isArray(stored.items)) return stored;
  } catch {
    // Ignore invalid local state and start clean.
  }
  return { items: [], drivers: [], selectedDriver: '*' };
}

async function extractDocxPoints(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const parsed = new DOMParser().parseFromString(result.value, 'text/html');
  const listNodes = [...parsed.body.querySelectorAll('li, td')];
  const paragraphNodes = [...parsed.body.querySelectorAll('p, h1, h2, h3')];
  const nodes = listNodes.length ? listNodes : paragraphNodes;
  const values = nodes
    .filter((node) => !(node.querySelector('strong, b') && !node.querySelector('li, td')))
    .map((node) => cleanPoint(node.textContent || ''))
    .filter(Boolean);
  const fallback = cleanPoint(parsed.body.textContent || '');
  const source = values.length ? values : fallback ? [fallback] : [];
  return source.map((name, index) => ({ id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`, name, driverId: '' }));
}

function pointCountLabel(count) {
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return 'точка';
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return 'точки';
  return 'точек';
}

function DriverFilter({ driver, count, active, onSelect, onRename, onDelete }) {
  return (
    <div className={`driver-filter ${active ? 'active' : ''}`}>
      <button className="driver-main" type="button" onClick={onSelect}>
        <span>{driver.name}</span>
        <small>{count}</small>
      </button>
      <button className="driver-more" type="button" aria-label={`Действия: ${driver.name}`} onClick={(event) => {
        event.stopPropagation();
        const action = window.prompt(`Действие для «${driver.name}»:\n1 — переименовать\n2 — удалить`, '1');
        if (action === '1') onRename();
        if (action === '2') onDelete();
      }}>⋯</button>
    </div>
  );
}

function RouteCard({ item, index, onEdit, onDelete, onAssign, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, openSide, dragTarget }) {
  return (
    <li
      className={`route-card ${openSide ? `open-${openSide}` : ''} ${dragTarget ? `drop-${dragTarget}` : ''}`}
      data-item-id={item.id}
      onPointerDown={(event) => onPointerDown(event, item.id)}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => onPointerUp(event, item.id)}
      onPointerCancel={onPointerCancel}
    >
      <div className="card-actions left-actions">
        <button type="button" className="action edit" onClick={() => onEdit(item)}>✎</button>
        <button type="button" className="action delete" onClick={() => onDelete(item.id)}>🗑</button>
      </div>
      <div className="card-actions right-actions">
        <button type="button" className="action assign" onClick={() => onAssign(item.id)}>Водитель</button>
      </div>
      <div className="card-content">
        <div className="stop-row"><span className="stop-number">{String(index + 1).padStart(2, '0')}</span><strong>{item.name}</strong></div>
        {item.comment && <div className="comment">{item.comment}</div>}
      </div>
      <button className="drag-handle" type="button" aria-label="Переместить остановку" onPointerDown={(event) => {
        event.stopPropagation();
        onPointerDown(event, item.id, true);
      }}>⋮⋮</button>
    </li>
  );
}

export default function App() {
  const [state, setState] = useState(readStoredState);
  const [status, setStatus] = useState('Изменения сохраняются автоматически');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openCard, setOpenCard] = useState(null);
  const [dragTarget, setDragTarget] = useState(null);
  const gesture = useRef(null);

  const save = useCallback((next) => {
    setState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setStatus('Сохранено автоматически');
    window.clearTimeout(save.timer);
    save.timer = window.setTimeout(() => setStatus('Изменения сохраняются автоматически'), 1600);
  }, []);

  const visibleItems = useMemo(() => state.selectedDriver === '*'
    ? state.items
    : state.items.filter((item) => item.driverId === state.selectedDriver), [state.items, state.selectedDriver]);

  const counts = useMemo(() => {
    const result = { '*': state.items.length, '': state.items.filter((item) => !item.driverId).length };
    state.drivers.forEach((driver) => { result[driver.id] = state.items.filter((item) => item.driverId === driver.id).length; });
    return result;
  }, [state.items, state.drivers]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      if (!file.name.toLowerCase().endsWith('.docx')) throw new Error('Поддерживается формат .docx. Сохраните старый .doc в .docx и загрузите его снова.');
      const items = await extractDocxPoints(file);
      if (!items.length) throw new Error('В документе не найден список точек.');
      save({ items, drivers: [], selectedDriver: '*' });
    } catch (err) {
      setError(err.message || 'Не удалось прочитать Word-файл.');
    } finally {
      setBusy(false); event.target.value = '';
    }
  };

  const editItem = (item) => {
    const name = window.prompt('Название контрагента', item.name);
    if (name === null || !name.trim()) return;
    const comment = window.prompt('Комментарий (необязательно)', item.comment || '');
    save({ ...state, items: state.items.map((entry) => entry.id === item.id ? { ...entry, name: name.trim(), comment: comment?.trim() || '' } : entry) });
  };

  const deleteItem = (id) => {
    const item = state.items.find((entry) => entry.id === id);
    if (!item || !window.confirm(`Удалить «${item.name}»?`)) return;
    save({ ...state, items: state.items.filter((entry) => entry.id !== id) });
  };

  const assignDriver = (id) => {
    const options = state.drivers.map((driver, index) => `${index + 1}. ${driver.name}`).join('\n');
    if (!state.drivers.length) { window.alert('Сначала создайте водителя.'); return; }
    const value = window.prompt(`Выберите водителя:\n${options}`, '1');
    const index = Number(value) - 1;
    if (!Number.isInteger(index) || !state.drivers[index]) return;
    save({ ...state, items: state.items.map((item) => item.id === id ? { ...item, driverId: state.drivers[index].id } : item) });
  };

  const addDriver = () => {
    const name = window.prompt('Имя водителя', `Водитель ${state.drivers.length + 1}`)?.trim();
    if (!name) return;
    save({ ...state, drivers: [...state.drivers, { id: `driver-${Date.now()}`, name }] });
  };

  const renameDriver = (driver) => {
    const name = window.prompt('Новое имя водителя', driver.name)?.trim();
    if (!name) return;
    save({ ...state, drivers: state.drivers.map((entry) => entry.id === driver.id ? { ...entry, name } : entry) });
  };

  const deleteDriver = (driver) => {
    if (!window.confirm(`Удалить водителя «${driver.name}»? Его точки перейдут в «Не назначено».`)) return;
    save({ ...state, drivers: state.drivers.filter((entry) => entry.id !== driver.id), items: state.items.map((item) => item.driverId === driver.id ? { ...item, driverId: '' } : item), selectedDriver: state.selectedDriver === driver.id ? '*' : state.selectedDriver });
  };

  const reorder = (id, targetId, after) => {
    if (!targetId || id === targetId) return;
    const sourceIndex = state.items.findIndex((item) => item.id === id);
    const targetIndex = state.items.findIndex((item) => item.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const next = [...state.items];
    const [source] = next.splice(sourceIndex, 1);
    let insertAt = next.findIndex((item) => item.id === targetId);
    if (after) insertAt += 1;
    next.splice(insertAt, 0, source);
    save({ ...state, items: next });
  };

  const pointerDown = (event, id, isHandle = false) => {
    if (event.target.closest('button') && !isHandle) return;
    const point = { x: event.clientX, y: event.clientY };
    gesture.current = { id, start: point, mode: isHandle ? 'pending-drag' : 'swipe', active: false, timer: null };
    if (isHandle) {
      gesture.current.timer = window.setTimeout(() => { gesture.current.active = true; gesture.current.mode = 'drag'; event.currentTarget.setPointerCapture?.(event.pointerId); }, 260);
    }
  };

  const pointerMove = (event) => {
    const current = gesture.current;
    if (!current) return;
    const dx = event.clientX - current.start.x;
    const dy = event.clientY - current.start.y;
    if (current.mode === 'pending-drag' && Math.abs(dy) + Math.abs(dx) > 8 && !current.active) return;
    if (current.mode === 'swipe' && !current.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) current.active = true;
    if (current.mode === 'swipe' && current.active) {
      event.preventDefault();
      if (dx < -50) setOpenCard({ id: current.id, side: 'left' });
      if (dx > 50) setOpenCard({ id: current.id, side: 'right' });
    }
    if (current.mode === 'drag' && current.active) {
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-item-id]');
      if (target && target.dataset.itemId !== current.id) setDragTarget({ id: current.id, targetId: target.dataset.itemId, after: event.clientY > target.getBoundingClientRect().top + target.offsetHeight / 2 });
    }
  };

  const pointerUp = (event, id) => {
    const current = gesture.current;
    if (!current || current.id !== id) return;
    window.clearTimeout(current.timer);
    if (current.mode === 'drag' && dragTarget) reorder(current.id, dragTarget.targetId, dragTarget.after);
    gesture.current = null; setDragTarget(null);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `marshrut-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url);
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div><p className="eyebrow">Route Builder</p><h1>Маршрут контрагентов</h1><p className="subtitle">Загрузите Word-список и подготовьте маршрут прямо в браузере.</p></div>
        <div className="header-actions"><label className="primary-button">{busy ? 'Читаем Word…' : 'Загрузить Word'}<input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleFile} disabled={busy} /></label><button type="button" className="secondary-button" onClick={() => save({ items: [], drivers: [], selectedDriver: '*' })}>Новый маршрут</button><button type="button" className="secondary-button" onClick={exportJson} disabled={!state.items.length}>Экспорт</button></div>
      </header>
      {error && <div className="notice error">{error}</div>}
      {!state.items.length ? <section className="empty-start"><div className="upload-icon">↥</div><h2>Начните с Word-файла</h2><p>Поддерживается .docx. Документ обрабатывается локально в браузере и не отправляется на сервер.</p><label className="primary-button large">Выбрать файл<input type="file" accept=".docx" onChange={handleFile} disabled={busy} /></label></section> : <div className="workspace"><aside className="sidebar"><div className="sidebar-title">Водители</div><button className={`filter-button ${state.selectedDriver === '*' ? 'active' : ''}`} onClick={() => setState({ ...state, selectedDriver: '*' })}>Все <span>{counts['*']}</span></button><button className={`filter-button ${state.selectedDriver === '' ? 'active' : ''}`} onClick={() => setState({ ...state, selectedDriver: '' })}>Не назначено <span>{counts['']}</span></button>{state.drivers.map((driver) => <DriverFilter key={driver.id} driver={driver} count={counts[driver.id] || 0} active={state.selectedDriver === driver.id} onSelect={() => setState({ ...state, selectedDriver: driver.id })} onRename={() => renameDriver(driver)} onDelete={() => deleteDriver(driver)} />)}<button className="add-driver" onClick={addDriver}>+</button></aside><section className="route-panel"><div className="route-toolbar"><div><span className="toolbar-label">Активный маршрут</span><strong>{state.selectedDriver === '*' ? 'Все водители' : state.selectedDriver === '' ? 'Не назначено' : state.drivers.find((driver) => driver.id === state.selectedDriver)?.name}</strong><span>{visibleItems.length} {pointCountLabel(visibleItems.length)}</span></div><span className="save-status">{status}</span></div><ol className="route-list">{visibleItems.map((item, index) => <RouteCard key={item.id} item={item} index={index} onEdit={editItem} onDelete={deleteItem} onAssign={assignDriver} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { gesture.current = null; setDragTarget(null); }} openSide={openCard?.id === item.id ? openCard.side : null} dragTarget={dragTarget?.id === item.id ? (dragTarget.after ? 'after' : 'before') : null} />)}</ol><button className="floating-add" onClick={() => { const name = window.prompt('Название нового контрагента'); if (name?.trim()) save({ ...state, items: [...state.items, { id: `item-${Date.now()}`, name: name.trim(), driverId: state.selectedDriver === '*' ? '' : state.selectedDriver, comment: '' }] }); }}>+ точка</button></section></div>}
    </main>
  );
}
