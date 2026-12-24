// Windows answer to the same keys as in the game: Escape closes, the arrows walk the list, the page keys read on.
const close = document.querySelector('.close'), rows = [...document.querySelectorAll('.rows a')], panel = document.querySelector('.panel');
// back to the screen of the home the visitor came from, however many windows ago that was
close.addEventListener('click', event => {
  const home = window.navigation?.currentEntry && navigation.entries().slice(0, navigation.currentEntry.index).findLast(entry => entry.url && new URL(entry.url).pathname === '/');
  if (event.metaKey || event.ctrlKey || event.shiftKey || !home) return;
  event.preventDefault(); navigation.traverseTo(home.key);
});
// a panel longer than the window says so at its foot, and can be reached and read without a mouse
const long = () => panel.scrollHeight > panel.clientHeight + 1 && getComputedStyle(panel).overflowY === 'auto';
const measure = () => { panel.tabIndex = long() ? 0 : -1; panel.classList.toggle('more', long() && panel.scrollHeight - panel.clientHeight - panel.scrollTop > 28); };
new ResizeObserver(measure).observe(panel); panel.addEventListener('scroll', measure, { passive: true }); panel.addEventListener('toggle', measure, true);
addEventListener('keydown', event => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input, select, textarea')) return;
  if (event.key === 'Escape') close.click();
  if (event.target.closest('.panel')) return;
  const page = { PageDown: 1, PageUp: -1 }[event.key], step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (page && long()) { panel.scrollBy({ top: page * panel.clientHeight * .85 }); event.preventDefault(); }
  if (!step || !rows.length) return;
  const at = rows.indexOf(document.activeElement), now = at < 0 ? rows.findIndex(row => row.classList.contains('on')) : at;
  rows[Math.min(rows.length - 1, Math.max(0, now + step))].focus(); event.preventDefault();
});
