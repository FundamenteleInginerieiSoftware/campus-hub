const root = document.getElementById('app');

function renderPlaceholder(text) {
  if (!root) return;
  const box = document.createElement('section');
  box.className = 'cockpit-placeholder';
  const heading = document.createElement('h1');
  heading.textContent = 'Campus Hub Demo Cockpit';
  const status = document.createElement('p');
  status.textContent = text;
  box.append(heading, status);
  root.replaceChildren(box);
}

async function init() {
  try {
    const res = await fetch('/api/bootstrap', { cache: 'no-store' });
    if (!res.ok) {
      renderPlaceholder(`Cockpit BFF returned HTTP ${res.status}`);
      return;
    }
    const data = await res.json();
    const target = data?.config?.target ?? 'unknown';
    const stepCount = Array.isArray(data?.steps) ? data.steps.length : 0;
    renderPlaceholder(`Connected to cockpit BFF (${target}, ${stepCount} demo steps loaded).`);
  } catch (err) {
    renderPlaceholder(`Failed to load cockpit bootstrap: ${err?.message || 'unknown error'}`);
  }
}

init();
