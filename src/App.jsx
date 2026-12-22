import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as mammoth from 'mammoth/mammoth.browser';
import { countItems, moveByAnchor, normalizePointText, pointCountLabel } from './routeModel.js';
import { buildRouteDocx } from './routeExport.js';

const STORAGE_KEY = 'route-builder-state-v1';

function emptyState() {
  return { items: [], drivers: [], selectedDriver: '*' };
}

function readStoredState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored && Array.isArray(stored.items) && Array.isArray(stored.drivers)) return { ...stored, items: normalizeItemIds(stored.items) };
  } catch {
    // Invalid local storage is treated as an empty route.
  }
  return emptyState();
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeItemIds(items) {
  const seen = new Set();
  return items.map((item) => {
    let id = item.id || makeId('point');
    while (seen.has(id)) id = makeId('point');
    seen.add(id);
    return { ...item, id };
  });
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
        {['edit', 'add-point', 'add-driver', 'rename-driver'].includes(dialog.type) && <form onSubmit={submit}><label className="field-label">{dialog.type === 'add-driver' || dialog.type === 'rename-driver' ? 'Имя водителя' : 'Название точки'}<input className="dialog-input" value={form.name || ''} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>{(dialog.type === 'edit' || dialog.type === 'add-point') && <label className="field-label">Комментарий <textarea className="dialog-input dialog-textarea" value={form.comment || ''} onChange={(event) => setForm({ ...form, comment: event.target.value })} rows="3" /></label>}<div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose}>Отмена</button><button type="submit" className="button primary">Сохранить</button></div></form>}
      </section>
    </div>
  );
}

function DriverFilter({ driver, count, active, onSelect, dropTarget }) {
  return <button className={`driver-filter ${active ? 'active' : ''} ${dropTarget ? 'drop-target' : ''}`} type="button" data-driver-id={driver.id} onClick={onSelect}><span>{driver.name}</span><b className="count-badge">{count}</b></button>;
}

function TrashIcon() {
  return <svg className="swipe-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7M14 10v7" /></svg>;
}

function CopyIcon() {
  return <svg className="swipe-action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="11" height="12" rx="2" /><path d="M15 7V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1" /></svg>;
}

function RouteCard({ item, index, swipeOffset, dragging, dropPosition, onEdit, onDelete, onAssign, onCopy, onCloseSwipe, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onStartDrag, onTouchDragStart, onTouchDragMove, onTouchDragEnd }) {
  const suppressActionClick = useRef(false);
  const actionGesture = useRef(null);
  const handlePointerDown = (event) => {
    actionGesture.current = event.target.closest('.swipe-tray button') ? { x: event.clientX } : null;
    onPointerDown(event, item.id, 'swipe');
  };
  const handlePointerMove = (event) => {
    if (actionGesture.current && event.clientX - actionGesture.current.x > 15) suppressActionClick.current = true;
    onPointerMove(event);
  };
  const handlePointerUp = (event) => {
    const wasAction = Boolean(actionGesture.current);
    actionGesture.current = null;
    if (wasAction && !suppressActionClick.current) return;
    onPointerUp(event, item.id);
  };
  const runAction = (event, action) => {
    if (suppressActionClick.current) {
      suppressActionClick.current = false;
      event.preventDefault();
      return;
    }
    onCloseSwipe();
    action();
  };
  return <li className={`route-card ${!item.comment ? 'compact' : ''} ${dragging ? 'is-dragging' : ''} ${dropPosition ? `drop-${dropPosition}` : ''}`} data-item-id={item.id} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={onPointerCancel}>
    {swipeOffset < 0 && <div className="swipe-tray swipe-tray-edit"><button type="button" className="action edit" onClick={(event) => runAction(event, () => onEdit(item))} aria-label="Редактировать точку">✎</button><button type="button" className="action delete" onClick={(event) => runAction(event, () => onDelete(item))} aria-label="Удалить точку"><TrashIcon /></button><button type="button" className="action assign" onClick={(event) => runAction(event, () => onAssign(item.id))} aria-label={item.driverId ? 'Снять водителя' : 'Переместить водителю'}>🚚</button><button type="button" className="action copy" onClick={(event) => runAction(event, () => onCopy(item))} aria-label="Копировать название заказа"><CopyIcon /></button></div>}
        <div className={`card-surface ${swipeOffset !== 0 ? 'is-swiping' : ''}`} style={{ transform: `translateX(${swipeOffset}px)` }}>
      <div className="card-content"><div className="stop-row"><span className="stop-number">{String(index + 1).padStart(2, '0')}</span><strong>{item.name}</strong></div>{item.comment && <div className="comment">{item.comment}</div>}</div>
      <button className="drag-handle" type="button" data-drag-grip="true" aria-label="Удерживайте, чтобы переместить" onPointerDown={(event) => { event.stopPropagation(); if (event.pointerType !== 'touch') onStartDrag(event, item.id); }} onTouchStart={(event) => { event.stopPropagation(); onTouchDragStart(event, item.id); }} onTouchMove={onTouchDragMove} onTouchEnd={onTouchDragEnd} onTouchCancel={onTouchDragEnd}>⠿</button>
    </div>
  </li>;
}

function ActiveRouteHeader({ name, count, canManage, onRename, onDelete, onDownload }) {
  const [offset, setOffset] = useState(0);
  const gesture = useRef(null);
  const closeSwipe = () => {
    const current = gesture.current;
    // Invalidate the gesture BEFORE releasing capture: late mobile pointer
    // events must not reopen the tray after an action or cancellation.
    gesture.current = null;
    if (current?.target.hasPointerCapture?.(current.pointerId)) {
      current.target.releasePointerCapture(current.pointerId);
    }
    setOffset(0);
  };
  const runAction = (action) => {
    closeSwipe();
    action();
  };
  const down = (event) => {
    if (!canManage || event.target.closest('button')) return;
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* synthetic events may not have a capturable pointer */ }
    gesture.current = { x: event.clientX, y: event.clientY, active: false, target: event.currentTarget, pointerId: event.pointerId };
  };
  const move = (event) => {
    if (!gesture.current) return;
    const dx = event.clientX - gesture.current.x;
    const dy = event.clientY - gesture.current.y;
    if (!gesture.current.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) gesture.current.active = true;
    if (!gesture.current.active) return;
    event.preventDefault();
    setOffset(Math.max(-156, Math.min(0, dx)));
  };
  const up = (event) => {
    if (!gesture.current) return;
    const dx = event.clientX - gesture.current.x;
    if (gesture.current.active && dx < -55) setOffset(-150);
    else if (gesture.current.active) setOffset(0);
    gesture.current = null;
  };

  return <div className={`route-toolbar-shell ${offset ? 'is-open' : ''}`}>
    {canManage && offset < 0 && <div className="route-toolbar-actions">
      <button type="button" className="toolbar-action edit" onClick={() => runAction(onRename)} aria-label="Редактировать водителя">✎</button>
      <button type="button" className="toolbar-action delete" onClick={() => runAction(onDelete)} aria-label="Удалить водителя">🗑</button>
      <button type="button" className="toolbar-action download" onClick={() => runAction(onDownload)} aria-label="Скачать маршрут"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg></button>
    </div>}
    <div className="route-toolbar" style={{ transform: `translateX(${offset}px)` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={closeSwipe}>
      <div><span className="toolbar-label">Активный маршрут</span><strong>{name}</strong><span className="route-count">{count}</span></div>
      {canManage && <span className="swipe-hint" aria-label="Свайпните влево для действий">← свайп</span>}
    </div>
  </div>;
}

export default function App() {
  const [state, setState] = useState(readStoredState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [swipe, setSwipe] = useState(null);
  const [dragTarget, setDragTarget] = useState(null);
  const [dragId, setDragId] = useState(null);
  const gesture = useRef(null);
  const dragSession = useRef(null);

  const save = useCallback((next) => {
    const normalized = { ...next, items: normalizeItemIds(next.items) };
    setState(normalized);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  }, []);

  const visibleItems = useMemo(() => state.selectedDriver === '*'
    ? state.items
    : state.items.filter((item) => item.driverId === state.selectedDriver), [state.items, state.selectedDriver]);
  const counts = useMemo(() => countItems(state.items, state.drivers), [state.items, state.drivers]);
  const activeName = state.selectedDriver === '*' ? 'Все водители' : state.selectedDriver === '' ? 'Не назначено' : state.drivers.find((driver) => driver.id === state.selectedDriver)?.name || 'Водитель';

  const downloadRoute = async () => {
    setError('');
    try {
      const blob = await buildRouteDocx(state);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Маршрут — ${activeName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')}.docx`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError('Не удалось подготовить Word-файл. Попробуйте скачать маршрут ещё раз.');
    }
  };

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
  const copyItemName = async (item) => {
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(item.name);
        } catch {
          const textarea = document.createElement('textarea');
          textarea.value = item.name;
          textarea.setAttribute('readonly', '');
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.append(textarea);
          textarea.select();
          textarea.setSelectionRange(0, textarea.value.length);
          const copied = document.execCommand('copy');
          textarea.remove();
          if (!copied) throw new Error('copy failed');
        }
      } else {
        throw new Error('clipboard unavailable');
      }
      setMessage('Название заказа скопировано');
      window.setTimeout(() => setMessage(''), 1800);
    } catch {
      setError('Не удалось скопировать название заказа.');
    }
  };

  const openAssign = (id) => {
    const item = state.items.find((entry) => entry.id === id);
    if (item?.driverId) {
      save({ ...state, items: state.items.map((entry) => entry.id === id ? { ...entry, driverId: '' } : entry) });
      return;
    }
    if (state.drivers.length === 0) {
      setDialog({ type: 'confirm', title: 'Нет водителей', message: 'Сначала создайте водителя в панели слева.', confirmLabel: 'Понятно' });
    } else if (state.drivers.length === 1) {
      save({ ...state, items: state.items.map((item) => item.id === id ? { ...item, driverId: state.drivers[0].id } : item) });
    } else {
      setDialog({ type: 'assign', title: 'К какому водителю переместить?', drivers: state.drivers, itemId: id });
    }
  };

  const addDriver = () => setDialog({ type: 'add-driver', title: 'Новый водитель', value: { name: `Водитель ${state.drivers.length + 1}` } });

  const submitDialog = (form) => {
    if (!dialog) return;
    if (dialog.type === 'confirm' && pendingFile) { closeDialog(); importFile(pendingFile); return; }
    if (dialog.type === 'confirm' && dialog.item) { save({ ...state, items: state.items.filter((item) => item.id !== dialog.item.id) }); closeDialog(); return; }
    if (dialog.type === 'assign') { save({ ...state, items: state.items.map((item) => item.id === dialog.itemId ? { ...item, driverId: form.driverId } : item) }); closeDialog(); return; }
    if (dialog.type === 'confirm' && dialog.driver) {
      save({ ...state, drivers: state.drivers.filter((driver) => driver.id !== dialog.driver.id), items: state.items.map((item) => item.driverId === dialog.driver.id ? { ...item, driverId: '' } : item), selectedDriver: state.selectedDriver === dialog.driver.id ? '*' : state.selectedDriver }); closeDialog(); return;
    }
    if (dialog.type === 'edit') { const name = form.name.trim(); if (!name) return; save({ ...state, items: state.items.map((item) => item.id === dialog.item.id ? { ...item, name, comment: form.comment?.trim() || '' } : item) }); closeDialog(); return; }
    if (dialog.type === 'add-point') { const name = form.name.trim(); if (!name) return; save({ ...state, items: [...state.items, { id: makeId('point'), name, comment: form.comment?.trim() || '', driverId: state.selectedDriver === '*' ? '' : state.selectedDriver }] }); closeDialog(); return; }
    if (dialog.type === 'add-driver') { const name = form.name.trim(); if (!name) return; save({ ...state, drivers: [...state.drivers, { id: makeId('driver'), name }] }); closeDialog(); return; }
    if (dialog.type === 'rename-driver') { const name = form.name.trim(); if (!name) return; save({ ...state, drivers: state.drivers.map((driver) => driver.id === dialog.driver.id ? { ...driver, name } : driver) }); closeDialog(); }
  };

  const selectDriver = (selectedDriver) => save({ ...state, selectedDriver });

  const startGesture = (event, id) => {
    const actionButton = event.target.closest('.swipe-tray button');
    if (event.target.closest('button') && !actionButton) return;
    const currentOpen = swipe?.id === id ? swipe.offset : 0;
    gesture.current = { id, startX: event.clientX, startY: event.clientY, baseOffset: currentOpen, active: false, fromAction: Boolean(actionButton) };
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* synthetic events may not have a capturable pointer */ }
  };

  const moveGesture = (event) => {
    const current = gesture.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) current.active = true;
    if (!current.active) return;
    event.preventDefault();
    setSwipe({ id: current.id, offset: Math.max(-274, Math.min(0, current.baseOffset + dx)) });
  };

  const endGesture = (event, id) => {
    const current = gesture.current;
    if (!current || current.id !== id) return;
    if (current.active) {
      const dx = event.clientX - current.startX;
      const finalOffset = Math.max(-274, Math.min(0, current.baseOffset + dx));
      if (current.baseOffset < 0 && dx > 15) setSwipe(null);
      else if (finalOffset <= -110) setSwipe({ id, offset: -270 });
      else setSwipe(null);
    } else if (current.baseOffset < 0) setSwipe(null);
    gesture.current = null;
  };

  const cleanupDrag = () => {
    const session = dragSession.current;
    if (!session) return;
    window.removeEventListener('pointermove', session.move);
    window.removeEventListener('pointerup', session.up);
    window.removeEventListener('pointercancel', session.cancel);
    window.removeEventListener('touchmove', session.move);
    window.removeEventListener('touchend', session.up);
    window.removeEventListener('touchcancel', session.cancel);
    window.removeEventListener('blur', session.cancel);
    if (session.autoScrollFrame) window.cancelAnimationFrame(session.autoScrollFrame);
    session.ghost.remove();
    dragSession.current = null;
    setDragId(null);
    setDragTarget(null);
  };

  const resolveDropTarget = (clientX, clientY, id) => {
    const element = document.elementFromPoint(clientX, clientY);
    const driver = element?.closest('[data-driver-id]');
    if (driver && driver.dataset.driverId) return { id, driverId: driver.dataset.driverId, targetId: null, place: null };
    const target = element?.closest('[data-item-id]');
    if (!target || target.dataset.itemId === id) return { id, driverId: null, targetId: null, place: null };
    const bounds = target.getBoundingClientRect();
    return { id, driverId: null, targetId: target.dataset.itemId, place: clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' };
  };

  const beginAutoScroll = () => {
    const tick = () => {
      const session = dragSession.current;
      if (!session) return;
      const edge = 90;
      const speed = session.lastY < edge ? -Math.max(4, Math.round((edge - session.lastY) / 8)) : session.lastY > window.innerHeight - edge ? Math.max(4, Math.round((session.lastY - (window.innerHeight - edge)) / 8)) : 0;
      if (speed) window.scrollBy(0, speed);
      session.autoScrollFrame = window.requestAnimationFrame(tick);
    };
    dragSession.current.autoScrollFrame = window.requestAnimationFrame(tick);
  };

  const startDrag = (event, id) => {
    event.preventDefault();
    cleanupDrag();
    const card = event.currentTarget.closest('[data-item-id]');
    const item = state.items.find((entry) => entry.id === id);
    if (!card || !item) return;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.textContent = item.name;
    document.body.append(ghost);
    setDragId(id);
    setSwipe(null);
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* synthetic events may not have a capturable pointer */ }

    const updateTarget = (moveEvent) => {
      moveEvent.preventDefault();
      dragSession.current.lastX = moveEvent.clientX;
      dragSession.current.lastY = moveEvent.clientY;
      ghost.style.left = `${moveEvent.clientX + 14}px`;
      ghost.style.top = `${moveEvent.clientY + 14}px`;
      setDragTarget(resolveDropTarget(moveEvent.clientX, moveEvent.clientY, id));
    };
    const finish = (upEvent) => {
      const session = dragSession.current;
      if (!session || session.finished) return;
      session.finished = true;
      const driver = document.elementFromPoint(upEvent.clientX, upEvent.clientY)?.closest('[data-driver-id]');
      const target = document.elementFromPoint(upEvent.clientX, upEvent.clientY)?.closest('[data-item-id]');
      if (driver?.dataset.driverId) {
        save({ ...state, items: state.items.map((entry) => entry.id === id ? { ...entry, driverId: driver.dataset.driverId } : entry) });
      } else if (target && target.dataset.itemId !== id) {
        const bounds = target.getBoundingClientRect();
        const place = upEvent.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
        save({ ...state, items: moveByAnchor(state.items, id, target.dataset.itemId, place) });
      }
      cleanupDrag();
    };
    const cancel = () => cleanupDrag();
    dragSession.current = { ghost, move: updateTarget, up: finish, cancel, lastX: event.clientX, lastY: event.clientY, autoScrollFrame: null };
    window.addEventListener('pointermove', updateTarget, { passive: false });
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
    window.addEventListener('blur', cancel, { once: true });
    beginAutoScroll();
  };

  const startTouchDrag = (event, id) => {
    const touch = event.touches[0];
    const item = state.items.find((entry) => entry.id === id);
    if (!touch || !item) return;
    event.preventDefault();
    cleanupDrag();
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.textContent = item.name;
    ghost.style.left = `${touch.clientX + 14}px`;
    ghost.style.top = `${touch.clientY + 14}px`;
    document.body.append(ghost);
    setDragId(id);
    setSwipe(null);

    const updateTarget = (moveEvent) => {
      const currentTouch = moveEvent.touches[0];
      if (!currentTouch) return;
      moveEvent.preventDefault();
      dragSession.current.lastX = currentTouch.clientX;
      dragSession.current.lastY = currentTouch.clientY;
      ghost.style.left = `${currentTouch.clientX + 14}px`;
      ghost.style.top = `${currentTouch.clientY + 14}px`;
      setDragTarget(resolveDropTarget(currentTouch.clientX, currentTouch.clientY, id));
    };
    const finish = (endEvent) => {
      const session = dragSession.current;
      if (!session || session.finished) return;
      session.finished = true;
      const currentTouch = endEvent.changedTouches[0];
      const driver = currentTouch && document.elementFromPoint(currentTouch.clientX, currentTouch.clientY)?.closest('[data-driver-id]');
      const target = currentTouch && document.elementFromPoint(currentTouch.clientX, currentTouch.clientY)?.closest('[data-item-id]');
      if (driver?.dataset.driverId) {
        save({ ...state, items: state.items.map((entry) => entry.id === id ? { ...entry, driverId: driver.dataset.driverId } : entry) });
      } else if (target && target.dataset.itemId !== id) {
        const bounds = target.getBoundingClientRect();
        const place = currentTouch.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
        save({ ...state, items: moveByAnchor(state.items, id, target.dataset.itemId, place) });
      }
      cleanupDrag();
    };
    const cancel = () => cleanupDrag();
    dragSession.current = { ghost, move: updateTarget, up: finish, cancel, kind: 'touch', lastX: touch.clientX, lastY: touch.clientY, autoScrollFrame: null };
    window.addEventListener('touchmove', updateTarget, { passive: false });
    window.addEventListener('touchend', finish, { once: true });
    window.addEventListener('touchcancel', cancel, { once: true });
    window.addEventListener('blur', cancel, { once: true });
    beginAutoScroll();
  };

  const moveTouchDrag = (event) => {
    if (dragSession.current?.kind === 'touch') event.preventDefault();
  };

  return <>
    <main className="app-shell">
      <header className="app-header"><div><p className="eyebrow">Route Builder</p><h1>Маршрут контрагентов</h1><p className="subtitle">Загрузите Word-список и подготовьте маршрут прямо в браузере.</p></div><label className="primary-button">{busy ? 'Читаем Word…' : 'Загрузить Word'}<input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onFileChange} disabled={busy} /></label></header>
      {error && <div className="notice error">{error}</div>}{message && <div className="notice success">{message}</div>}
      {!state.items.length ? <section className="empty-start"><div className="upload-icon">↥</div><h2>Начните с Word-файла</h2><p>Поддерживается .docx. Документ обрабатывается локально в браузере и не отправляется на сервер.</p><label className="primary-button large">Выбрать файл<input type="file" accept=".docx" onChange={onFileChange} disabled={busy} /></label></section> : <div className="workspace"><aside className="sidebar"><div className="sidebar-title">Водители</div><button className={`filter-button ${state.selectedDriver === '*' ? 'active' : ''}`} onClick={() => selectDriver('*')}><span>Все</span><b className="count-badge">{counts.all}</b></button><button className={`filter-button ${state.selectedDriver === '' ? 'active' : ''}`} onClick={() => selectDriver('')}><span>Не назначено</span><b className="count-badge">{counts.unassigned}</b></button>{state.drivers.map((driver) => <DriverFilter key={driver.id} driver={driver} count={counts[driver.id] || 0} active={state.selectedDriver === driver.id} dropTarget={dragTarget?.driverId === driver.id} onSelect={() => selectDriver(driver.id)} />)}<button className="add-driver" type="button" onClick={addDriver}>+</button></aside><section className="route-panel">{state.drivers.some((driver) => driver.id === state.selectedDriver) && <ActiveRouteHeader key={`driver-header-${state.selectedDriver}`} onDownload={downloadRoute} name={activeName} count={`${visibleItems.length} ${pointCountLabel(visibleItems.length)}`} canManage={state.selectedDriver !== '*' && state.selectedDriver !== ''} onRename={() => { const driver = state.drivers.find((entry) => entry.id === state.selectedDriver); if (driver) setDialog({ type: 'rename-driver', title: 'Переименовать водителя', value: { name: driver.name }, driver }); }} onDelete={() => { const driver = state.drivers.find((entry) => entry.id === state.selectedDriver); if (driver) setDialog({ type: 'confirm', title: 'Удалить водителя?', message: `Точки водителя «${driver.name}» перейдут в «Не назначено».`, confirmLabel: 'Удалить', danger: true, driver }); }} />}<div className="orders-swipe-hint">Свайп карточки влево — действия</div><ol key={state.selectedDriver} className="route-list">{visibleItems.map((item, index) => <RouteCard key={item.id} item={item} index={index} swipeOffset={swipe?.id === item.id ? swipe.offset : 0} dragging={dragId === item.id} dropPosition={dragTarget?.targetId === item.id ? dragTarget.place : null} onEdit={editItem} onDelete={deleteItem} onAssign={openAssign} onCopy={copyItemName} onCloseSwipe={() => setSwipe(null)} onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture} onStartDrag={startDrag} onTouchDragStart={startTouchDrag} onTouchDragMove={moveTouchDrag} onTouchDragEnd={() => {}} onPointerCancel={() => { gesture.current = null; cleanupDrag(); setSwipe(null); }} />)}</ol><button className="floating-add" type="button" onClick={() => setDialog({ type: 'add-point', title: 'Новая точка', value: { name: '', comment: '' } })}>+ точка</button></section></div>}
    </main>
    <Dialog dialog={dialog} onClose={closeDialog} onSubmit={submitDialog} />
  </>;
}
