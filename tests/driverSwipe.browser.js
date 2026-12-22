// Run in a disposable browser context at the Vite dev URL, seeded with:
// selectedDriver: 'swipe-qa', drivers: [{ id: 'swipe-qa', name: 'Тест' }],
// items: [{ id: 'swipe-point', name: 'Склад', driverId: 'swipe-qa' }].
// import('/tests/driverSwipe.browser.js').then(m => m.runDriverSwipeRegression())
export async function runDriverSwipeRegression() {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 25));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const header = () => document.querySelector('.route-toolbar');
  const pointer = async (type, x, pointerId = 71) => {
    header().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId, clientX: x, clientY: 280 }));
    await pause();
  };
  const closed = (stage) => {
    assert(header()?.style.transform === 'translateX(0px)', `${stage}: header still displaced`);
    assert(!document.querySelector('.route-toolbar-actions'), `${stage}: action tray still open`);
  };
  const state = JSON.parse(localStorage.getItem('route-builder-state-v1'));
  assert(state.selectedDriver === 'swipe-qa', 'Use the isolated swipe-qa fixture, not user data');
  const passed = [];
  for (const action of ['edit', 'delete']) {
    // Reproduce a dropped/delayed pointerup, followed by action activation.
    await pointer('pointerdown', 320);
    await pointer('pointermove', 140);
    document.querySelector(`.toolbar-action.${action}`).click();
    await pause();
    closed(`${action}: action click`);
    assert(document.querySelector('[role=dialog]'), `${action}: dialog missing`);
    await pointer('pointermove', 120);
    await pointer('pointerup', 120);
    closed(`${action}: delayed gesture events`);
    document.querySelector('.dialog-close').click();
    await pause();
    closed(`${action}: cancel dialog`);
    passed.push(`${action}: late events cannot reopen tray`);
  }
  // Ordinary completed swipe + rename and save.
  await pointer('pointerdown', 320);
  await pointer('pointermove', 140);
  await pointer('pointerup', 140);
  document.querySelector('.toolbar-action.edit').click();
  await pause();
  const input = document.querySelector('.dialog-input');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Тест — новое имя');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await pause();
  document.querySelector('.dialog form').requestSubmit();
  await pause();
  closed('rename saved');
  assert(header().querySelector('strong').textContent === 'Тест — новое имя', 'Renamed driver not rendered');
  passed.push('rename saved with tray closed');
  // Delete must unmount the header and preserve the route point.
  await pointer('pointerdown', 320);
  await pointer('pointermove', 140);
  await pointer('pointerup', 140);
  document.querySelector('.toolbar-action.delete').click();
  await pause();
  closed('delete confirmation');
  document.querySelector('.dialog .danger').click();
  await pause();
  assert(!header() && !document.querySelector('.route-toolbar-actions'), 'Deleted driver left a header/tray behind');
  const saved = JSON.parse(localStorage.getItem('route-builder-state-v1'));
  assert(saved.selectedDriver === '*' && saved.drivers.length === 0, 'Deleted driver remains selected');
  assert(saved.items.length === 1 && saved.items[0].driverId === '', 'Driver deletion lost the point');
  passed.push('delete saved without orphan tray; point unassigned');
  return passed;
}
