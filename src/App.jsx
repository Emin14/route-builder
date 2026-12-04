import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as mammoth from 'mammoth/mammoth.browser';
import { countItems, moveByAnchor, normalizePointText, pointCountLabel } from './routeModel.js';

const STORAGE_KEY = 'route-builder-state-v1';

function emptyState() {
  return { items: [], drivers: [], selectedDriver: '*' };
}

function readStoredState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored && Array.isArray(stored.items) && Array.isArray(stored.drivers)) return stored;
  } catch {
    // Invalid local storage is treated as an empty route.
  }
  return emptyState();
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function extractDocxPoints(file) {
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const parsed = new DOMParser().parseFromString(result.value, 'text/html');
  const listNodes = [...parsed.body.querySelectorAll('li, td')];
  const paragraphNodes = [...parsed.body.querySelectorAll('p, h1, h2, h3')];
  const nodes = listNodes.length ? listNodes : paragraphNodes;
  const names = nodes
    .filter((node) => !(node.querySelector('strong, b') && !node.querySelector('li, td')))
    .map((node) => normalizePointText(node.textContent || ''))
    .filter(Boolean);
  return names.map((name) => ({ id: makeId('point'), name, comment: '', driverId: '' }));
}

function Dialog({ dialog, onClose, onSubmit }) {
  const [form, setForm] = useState(dialog?.value || { name: '', comment: '' });
  useEffect(() => setForm(dialog?.value || { name: '', comment: '' }), [dialog]);
  if (!dialog) return null;

  const submit = (event) => {
    event.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="dialog-header"><h2 id="dialog-title">{dialog.title}</h2><button type="button" className="dialog-close" onClick={onClose} aria-label="Закрыть">×</button></div>
        {dialog.type === 'assign' && <div className="choice-list">{dialog.drivers.map((driver) => <button key={driver.id} type="button" className="choice-button" onClick={() => onSubmit({ driverId: driver.id })}>{driver.name}</button>)}<button type="button" className="choice-button muted" onClick={onClose}>Отмена</button></div>}
        {dialog.type === 'confirm' && <><p className="dialog-message">{dialog.message}</p><div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose}>Отмена</button><button type="button" className={`button ${dialog.danger ? 'danger' : 'primary'}`} onClick={() => onSubmit({})}>{dialog.confirmLabel || 'Продолжить'}</button></div></>}
        {dialog.type === 'driver-actions' && <div className="choice-list"><button type="button" className="choice-button" onClick={() => onSubmit({ action: 'rename' })}>Переименовать</button><button type="button" className="choice-button danger-text" onClick={() => onSubmit({ action: 'delete' })}>Удалить водителя</button><button type="button" className="choice-button muted" onClick={onClose}>Отмена</button></div>}
        {['edit', 'add-point', 'add-driver', 'rename-driver'].includes(dialog.type) && <form onSubmit={submit}><label className="field-label">{dialog.type === 'add-driver' || dialog.type === 'rename-driver' ? 'Имя водителя' : 'Название точки'}<input autoFocus className="dialog-input" value={form.name || ''} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>{(dialog.type === 'edit' || dialog.type === 'add-point') && <label className="field-label">Комментарий <textarea className="dialog-input dialog-textarea" value={form.comment || ''} onChange={(event) => setForm({ ...form, comment: event.target.value })} rows="3" /></label>}<div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose}>Отмена</button><button type="submit" className="button primary">Сохранить</button></div></form>}
      </section>
    </div>
  );
}

function DriverFilter({ driver, count, active, onSelect, onActions }) {
  return <div className={`driver-filter ${active ? 'active' : ''}`}><button className="driver-main" type="button" onClick={onSelect}><span>{driver.name}</span><b className="count-badge">{count}</b></button><button className="driver-more" type="button" aria-label={`Действия: ${driver.name}`} onClick={onActions}>⋯</button></div>;
}

function RouteCard({ item, index, swipeOffset, dragging, dropPosition, onEdit, onDelete, onAssign, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }) {
  return <li className={`route-card ${dragging ? 'is-dragging' : ''} ${dropPosition ? `drop-${dropPosition}` : ''}`} data-item-id={item.id} onPointerDown={(event) => onPointerDown(event, item.id, 'swipe')} onPointerMove={onPointerMove} onPointerUp={(event) => onPointerUp(event, item.id)} onPointerCancel={onPointerCancel}>
    <div className="card-underlay left-actions"><button type="button" className="action edit" onClick={() => onEdit(item)}>✎ <span>Изменить</span></button><button type="button" className="action delete" onClick={() => onDelete(item)}>🗑 <span>Удалить</span></button></div>
    <div className="card-underlay right-actions"><button type="button" className="action assign" onClick={() => onAssign(item.id)}>Назначить</button></div>
    <div className="card-surface" style={{ transform: `translateX(${swipeOffset}px)` }}>
      <div className="card-content"><div className="stop-row"><span className="stop-number">{String(index + 1).padStart(2, '0')}</span><strong>{item.name}</strong></div>{item.comment && <div className="comment">{item.comment}</div>}</div>
      <button className="drag-handle" type="button" data-drag-grip="true" aria-label="Удерживайте, чтобы переместить" onPointerDown={(event) => { event.stopPropagation(); onPointerDown(event, item.id, 'drag'); }}>⋮⋮</button>
    </div>
  </li>;
}

export default function App() {
  const [state, setState] = useState(readStoredState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Сохраняется автоматически');
  const [dialog, setDialog] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [swipe, setSwipe] = useState(null);
  const [dragTarget, setDragTarget] = useState(null);
  const gesture = useRef(null);
  const saveTimer = useRef(null);

  const save = useCallback((next) => {
    setState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setStatus('Сохранено');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setStatus('Сохраняется автоматически'), 1800);
  }, []);

  const visibleItems = useMemo(() => state.selectedDriver === '*'
    ? state.items
    : state.items.filter((item) => item.driverId === state.selectedDriver), [state.items, state.selectedDriver]);
  const counts = useMemo(() => countItems(state.items, state.drivers), [state.items, state.drivers]);
  const activeName = state.selectedDriver === '*' ? 'Все водители' : state.selectedDriver === '' ? 'Не назначено' : state.drivers.find((driver) => driver.id === state.selectedDriver)?.name || 'Водитель';

  const closeDialog = () => { setDialog(null); setPendingFile(null); };

  const importFile = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      if (!file.name.toLowerCase().endsWith('.docx')) throw new Error('Поддерживается только .docx. Старый .doc нужно пересохранить в Word как .docx.');
      const items = await extractDocxPoints(file);
      if (!items.length) throw new Error('В документе не найден список точек.');
      save({ items, drivers: [], selectedDriver: '*' });
      setSwipe(null);
    } catch (err) {
      setError(err.message || 'Не удалось прочитать Word-файл.');
    } finally {
      setBusy(false);
    }
  };

  const onFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (state.items.length) {
      setPendingFile(file);
      setDialog({ type: 'confirm', title: 'Заменить маршрут?', message: 'Текущий список будет заменён новым Word-файлом. Это действие нельзя отменить.', confirmLabel: 'Загрузить новый', danger: true });
    } else importFile(file);
  };

  const editItem = (item) => setDialog({ type: 'edit', title: 'Изменить точку', value: { name: item.name, comment: item.comment || '' }, item });
  const deleteItem = (item) => setDialog({ type: 'confirm', title: 'Удалить точку?', message: `«${item.name}» будет удалена из маршрута.`, confirmLabel: 'Удалить', danger: true, item });

  const openAssign = (id) => {
    if (state.drivers.length === 0) {
      setDialog({ type: 'confirm', title: 'Нет водителей', message: 'Сначала создайте водителя в панели слева.', confirmLabel: 'Понятно' });
    } else if (state.drivers.length === 1) {
      save({ ...state, items: state.items.map((item) => item.id === id ? { ...item, driverId: state.drivers[0].id } : item) });
    } else {
      setDialog({ type: 'assign', title: 'К какому водителю переместить?', drivers: state.drivers, itemId: id });
    }
  };

  const addDriver = () => setDialog({ type: 'add-driver', title: 'Новый водитель', value: { name: `Водитель ${state.drivers.length + 1}` } });
  const driverActions = (driver) => setDialog({ type: 'driver-actions', title: driver.name, driver });

  const submitDialog = (form) => {
    if (!dialog) return;
    if (dialog.type === 'confirm' && pendingFile) { closeDialog(); importFile(pendingFile); return; }
    if (dialog.type === 'confirm' && dialog.item) { save({ ...state, items: state.items.filter((item) => item.id !== dialog.item.id) }); closeDialog(); return; }
    if (dialog.type === 'assign') { save({ ...state, items: state.items.map((item) => item.id === dialog.itemId ? { ...item, driverId: form.driverId } : item) }); closeDialog(); return; }
    if (dialog.type === 'driver-actions') {
      if (form.action === 'rename') { setDialog({ type: 'rename-driver', title: 'Переименовать водителя', value: { name: dialog.driver.name }, driver: dialog.driver }); return; }
      if (form.action === 'delete') { setDialog({ type: 'confirm', title: 'Удалить водителя?', message: `Точки водителя «${dialog.driver.name}» перейдут в «Не назначено».`, confirmLabel: 'Удалить', danger: true, driver: dialog.driver }); return; }
    }
    if (dialog.type === 'confirm' && dialog.driver) {
      save({ ...state, drivers: state.drivers.filter((driver) => driver.id !== dialog.driver.id), items: state.items.map((item) => item.driverId === dialog.driver.id ? { ...item, driverId: '' } : item), selectedDriver: state.selectedDriver === dialog.driver.id ? '*' : state.selectedDriver }); closeDialog(); return;
    }
    if (dialog.type === 'edit') { const name = form.name.trim(); if (!name) return; save({ ...state, items: state.items.map((item) => item.id === dialog.item.id ? { ...item, name, comment: form.comment?.trim() || '' } : item) }); closeDialog(); return; }
    if (dialog.type === 'add-point') { const name = form.name.trim(); if (!name) return; save({ ...state, items: [...state.items, { id: makeId('point'), name, comment: form.comment?.trim() || '', driverId: state.selectedDriver === '*' ? '' : state.selectedDriver }] }); closeDialog(); return; }
    if (dialog.type === 'add-driver') { const name = form.name.trim(); if (!name) return; save({ ...state, drivers: [...state.drivers, { id: makeId('driver'), name }] }); closeDialog(); return; }
    if (dialog.type === 'rename-driver') { const name = form.name.trim(); if (!name) return; save({ ...state, drivers: state.drivers.map((driver) => driver.id === dialog.driver.id ? { ...driver, name } : driver) }); closeDialog(); }
  };

  const selectDriver = (selectedDriver) => save({ ...state, selectedDriver });

  const startGesture = (event, id, type) => {
    if (type === 'swipe' && event.target.closest('button')) return;
    const currentOpen = swipe?.id === id ? swipe.offset : 0;
    gesture.current = { id, type, startX: event.clientX, startY: event.clientY, baseOffset: currentOpen, active: false, timer: null };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (type === 'drag') {
      gesture.current.timer = window.setTimeout(() => { if (gesture.current?.id === id) gesture.current.active = true; }, 280);
    }
  };

  const moveGesture = (event) => {
    const current = gesture.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (current.type === 'drag') {
      if (!current.active) { if (Math.hypot(dx, dy) > 10) { window.clearTimeout(current.timer); gesture.current = null; } return; }
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-item-id]');
      if (target && target.dataset.itemId !== current.id) {
        const bounds = target.getBoundingClientRect();
        setDragTarget({ id: current.id, targetId: target.dataset.itemId, place: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' });
      }
      return;
    }
    if (!current.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) current.active = true;
    if (!current.active) return;
    event.preventDefault();
    setSwipe({ id: current.id, offset: Math.max(-122, Math.min(122, current.baseOffset + dx)) });
  };

  const endGesture = (event, id) => {
    const current = gesture.current;
    if (!current || current.id !== id) return;
    window.clearTimeout(current.timer);
    if (current.type === 'drag' && current.active && dragTarget) {
      save({ ...state, items: moveByAnchor(state.items, id, dragTarget.targetId, dragTarget.place) });
      setDragTarget(null); setSwipe(null);
    } else if (current.type === 'swipe' && current.active) {
      const dx = event.clientX - current.startX;
      const finalOffset = Math.max(-122, Math.min(122, current.baseOffset + dx));
      if (current.baseOffset < 0 && dx > 15) setSwipe(null);
      else if (finalOffset <= -58) setSwipe({ id, offset: -116 });
      else if (dx >= 58 && current.baseOffset === 0) { setSwipe(null); openAssign(id); }
      else setSwipe(null);
    } else if (current.type === 'swipe' && !current.active && current.baseOffset < 0) setSwipe(null);
    gesture.current = null;
  };

  return <>
    <main className="app-shell">
      <header className="app-header"><div><p className="eyebrow">Route Builder</p><h1>Маршрут контрагентов</h1><p className="subtitle">Загрузите Word-список и подготовьте маршрут прямо в браузере.</p></div><label className="primary-button">{busy ? 'Читаем Word…' : 'Загрузить Word'}<input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onFileChange} disabled={busy} /></label></header>
      {error && <div className="notice error">{error}</div>}
      {!state.items.length ? <section className="empty-start"><div className="upload-icon">↥</div><h2>Начните с Word-файла</h2><p>Поддерживается .docx. Документ обрабатывается локально в браузере и не отправляется на сервер.</p><label className="primary-button large">Выбрать файл<input type="file" accept=".docx" onChange={onFileChange} disabled={busy} /></label></section> : <div className="workspace"><aside className="sidebar"><div className="sidebar-title">Водители</div><button className={`filter-button ${state.selectedDriver === '*' ? 'active' : ''}`} onClick={() => selectDriver('*')}><span>Все</span><b className="count-badge">{counts.all}</b></button><button className={`filter-button ${state.selectedDriver === '' ? 'active' : ''}`} onClick={() => selectDriver('')}><span>Не назначено</span><b className="count-badge">{counts.unassigned}</b></button>{state.drivers.map((driver) => <DriverFilter key={driver.id} driver={driver} count={counts[driver.id] || 0} active={state.selectedDriver === driver.id} onSelect={() => selectDriver(driver.id)} onActions={() => driverActions(driver)} />)}<button className="add-driver" type="button" onClick={addDriver}>+</button></aside><section className="route-panel"><div className="route-toolbar"><div><span className="toolbar-label">Активный маршрут</span><strong>{activeName}</strong><span className="route-count">{visibleItems.length} {pointCountLabel(visibleItems.length)}</span></div><span className="save-status">{status}</span></div><ol className="route-list">{visibleItems.map((item, index) => <RouteCard key={item.id} item={item} index={index} swipeOffset={swipe?.id === item.id ? swipe.offset : 0} dragging={dragTarget?.id === item.id} dropPosition={dragTarget?.targetId === item.id ? dragTarget.place : null} onEdit={editItem} onDelete={deleteItem} onAssign={openAssign} onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={() => { window.clearTimeout(gesture.current?.timer); gesture.current = null; setDragTarget(null); setSwipe(null); }} />)}</ol><button className="floating-add" type="button" onClick={() => setDialog({ type: 'add-point', title: 'Новая точка', value: { name: '', comment: '' } })}>+ точка</button></section></div>}
    </main>
    <Dialog dialog={dialog} onClose={closeDialog} onSubmit={submitDialog} />
  </>;
}
