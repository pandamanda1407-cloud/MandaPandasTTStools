import './tree-renderer.js';

const tree = document.querySelector('#overlay-tree');
let stopped = false;
let timeout;

async function refresh() {
  let delay = 1000;
  try {
    const response = await fetch('/api/overlay', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Overlay state unavailable');
    const state = await response.json();
    if (!state?.settings || !state?.goal) throw new Error('Invalid overlay state');
    tree.state = state;
  } catch {
    // Keep the last received tree during a short interruption.
    delay = 2500;
  } finally {
    if (!stopped) timeout = setTimeout(refresh, delay);
  }
}

window.addEventListener('pagehide', () => { stopped = true; clearTimeout(timeout); });
window.addEventListener('pageshow', () => { if (stopped) { stopped = false; void refresh(); } });
void refresh();
