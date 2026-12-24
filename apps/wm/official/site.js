// The web world runs on a separate server that is not always on. Without this
// script its link still works: the router answers with the closed page.
const door = document.querySelector('[data-play-status]');

async function check() {
  let open;
  try {
    const response = await fetch(door.dataset.playStatus, { cache: 'no-store' });
    if (!response.ok) return;
    ({ open } = await response.json());
  } catch { return; }
  const link = door.querySelector('a');
  if (!door.dataset.open) {
    if (!open) { door.querySelector('span').textContent = door.dataset.closed; link.remove(); }
    return;
  }
  if (open) { door.querySelector('span').textContent = door.dataset.open; link.hidden = false; }
  else setTimeout(check, 30000);
}

if (door) check();
