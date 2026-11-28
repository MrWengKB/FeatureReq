import { WORKER_URL } from './config.js';
import { setupEditor } from './editor.js';

const form = document.getElementById('request-form');
const select = document.getElementById('app');
const appLink = document.getElementById('app-link');
const statusEl = document.getElementById('status');
const submitBtn = document.getElementById('submit');
const editor = setupEditor(document.getElementById('editor'));

const params = new URLSearchParams(location.search);
const wantedApp = (params.get('app') || '').toLowerCase();
let apps = [];

function setStatus(msg, kind = '') {
  statusEl.textContent = msg;
  statusEl.className = 'status ' + kind;
}

async function loadApps() {
  try {
    const [all, enabled] = await Promise.all([
      fetch('apps.json', { cache: 'no-cache' }).then((r) => r.json()),
      fetch(`${WORKER_URL}/apps`).then((r) => (r.ok ? r.json() : { enabled: [] })),
    ]);
    const on = new Set(enabled.enabled || []);
    apps = (all.apps || []).filter((a) => on.has(a.id));
  } catch (e) {
    console.error(e);
    apps = [];
  }

  select.innerHTML = '';
  if (!apps.length) {
    select.append(new Option('No apps are taking requests right now', ''));
    select.disabled = true;
    submitBtn.disabled = true;
    return;
  }
  select.append(new Option('Choose an app…', ''));
  for (const a of apps) select.append(new Option(a.name, a.id));
  const match = apps.find((a) => a.id.toLowerCase() === wantedApp);
  if (match) select.value = match.id;
  showAppLink();
}

function showAppLink() {
  const app = apps.find((a) => a.id === select.value);
  if (app && (app.description || app.url)) {
    appLink.hidden = false;
    appLink.innerHTML = '';
    if (app.description) appLink.append(app.description + ' ');
    if (app.url) {
      const a = document.createElement('a');
      a.href = app.url; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Open app';
      appLink.append(a);
    }
  } else {
    appLink.hidden = true;
  }
}
select.addEventListener('change', showAppLink);

function clearForm() {
  const keep = select.value;
  form.reset();
  select.value = keep;
  editor.reset();
  setStatus('');
}

document.getElementById('clear').addEventListener('click', () => {
  const dirty = ['email', 'title', 'details'].some((id) => form[id].value.trim());
  if (!dirty || confirm('Clear everything you typed?')) clearForm();
});

document.getElementById('cancel').addEventListener('click', () => {
  const app = apps.find((a) => a.id === select.value);
  if (document.referrer && new URL(document.referrer).origin !== location.origin) {
    history.back();
  } else if (app?.url) {
    location.href = app.url;
  } else if (history.length > 1) {
    history.back();
  } else {
    clearForm();
  }
});

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const data = {
    app: select.value,
    email: form.email.value.trim(),
    title: form.title.value.trim(),
    details: form.details.value.trim(),
    website: form.website.value,
  };
  if (!data.app) return setStatus('Please choose an app.', 'error'), select.focus();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return setStatus('Please enter a valid email.', 'error'), form.email.focus();
  if (!data.title) return setStatus('Please add a title.', 'error'), form.title.focus();
  if (!data.details) return setStatus('Please describe your request.', 'error'), form.details.focus();

  submitBtn.disabled = true;
  setStatus('Sending…');
  try {
    const res = await fetch(`${WORKER_URL}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
    if (typeof gtag === 'function') gtag('event', 'feature_request', { app: data.app });
    clearForm();
    setStatus('Thanks! Your request has been sent.', 'ok');
  } catch (e) {
    setStatus(`Sorry, it didn't send: ${e.message}`, 'error');
  } finally {
    submitBtn.disabled = false;
  }
});

loadApps();
