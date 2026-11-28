import { WORKER_URL } from './config.js';

const login = document.getElementById('login');
const settings = document.getElementById('settings');
const list = document.getElementById('app-list');
const toEmail = document.getElementById('to-email');
const statusEl = document.getElementById('status');
const KEY = 'featurereq-admin';

let password = sessionStorage.getItem(KEY) || '';
let apps = [];

document.getElementById('example-link').textContent =
  new URL('./?app=YourRepoName', location.href).href;

function setStatus(msg, kind = '') {
  statusEl.textContent = msg;
  statusEl.className = 'status ' + kind;
}

async function api(path, options = {}) {
  const res = await fetch(`${WORKER_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${password}`, ...options.headers },
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(out.error || `Error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return out;
}

function render(cfg) {
  const enabled = new Set(cfg.enabled || []);
  const known = new Set(cfg.known || []);
  list.innerHTML = '';
  if (!apps.length) {
    list.innerHTML = '<li class="muted">No apps found yet. Add a link to this form in a repo, then rescan.</li>';
  }
  for (const a of apps) {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = a.id;
    cb.checked = enabled.has(a.id);
    const name = document.createElement('span');
    name.className = 'app-name';
    name.textContent = a.name;
    label.append(cb, name);
    if (cfg.known && !known.has(a.id)) {
      const b = document.createElement('span');
      b.className = 'badge';
      b.textContent = 'new';
      label.append(b);
    }
    if (a.description) {
      const d = document.createElement('span');
      d.className = 'app-desc';
      d.textContent = a.description;
      label.append(d);
    }
    li.append(label);
    list.append(li);
  }
  toEmail.value = cfg.email || '';
}

async function open() {
  setStatus('Loading…');
  try {
    const [all, cfg] = await Promise.all([
      fetch('apps.json', { cache: 'no-cache' }).then((r) => r.json()),
      api('/admin/settings'),
    ]);
    apps = all.apps || [];
    document.getElementById('scanned').textContent = all.generated
      ? `Last scan: ${new Date(all.generated).toLocaleString()}.` : '';
    render(cfg);
    login.hidden = true;
    settings.hidden = false;
    setStatus('');
  } catch (e) {
    if (e.status === 401) {
      sessionStorage.removeItem(KEY);
      password = '';
      login.hidden = false;
      settings.hidden = true;
      setStatus('');
      alertLogin('Wrong password.');
    } else {
      alertLogin(`Couldn't reach the Worker: ${e.message}`);
    }
  }
}

function alertLogin(msg) {
  let p = login.querySelector('.status');
  if (!p) {
    p = document.createElement('p');
    login.insertBefore(p, login.querySelector('.actions'));
  }
  p.className = 'status error';
  p.textContent = msg;
}

login.addEventListener('submit', (ev) => {
  ev.preventDefault();
  password = document.getElementById('password').value;
  sessionStorage.setItem(KEY, password);
  open();
});

settings.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const email = toEmail.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setStatus('Please enter a valid email.', 'error');
  const enabled = [...list.querySelectorAll('input:checked')].map((c) => c.value);
  setStatus('Saving…');
  try {
    const cfg = await api('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ enabled, email, known: apps.map((a) => a.id) }),
    });
    render(cfg);
    setStatus('Saved.', 'ok');
  } catch (e) {
    setStatus(`Not saved: ${e.message}`, 'error');
  }
});

document.getElementById('all').addEventListener('click', () =>
  list.querySelectorAll('input').forEach((c) => (c.checked = true)));
document.getElementById('none').addEventListener('click', () =>
  list.querySelectorAll('input').forEach((c) => (c.checked = false)));

document.getElementById('logout').addEventListener('click', () => {
  sessionStorage.removeItem(KEY);
  location.reload();
});

document.getElementById('rescan').addEventListener('click', async () => {
  setStatus('Starting scan…');
  try {
    await api('/admin/rescan', { method: 'POST' });
    setStatus('Scan started. New apps appear here in about two minutes (reload the page).', 'ok');
  } catch (e) {
    setStatus(`Couldn't start the scan: ${e.message}`, 'error');
  }
});

if (password) open();
