import { api } from './config.js';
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
      api('apps').catch((e) => (console.error(e), { enabled: [] })),
    ]);
    const on = new Set(enabled.enabled || []);
    apps = (all.apps || []).filter((a) => on.has(a.id));
  } catch (e) {
    console.error(e);
    apps = [];
  }

  select.innerHTML = '';
  if (!apps.length) {
    select.append(new Option('No apps are taking requests right now · 暂时没有接受建议的应用', ''));
    select.disabled = true;
    submitBtn.disabled = true;
    return;
  }
  select.append(new Option('Choose an app… 请选择应用…', ''));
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
      a.textContent = 'Open app 打开应用';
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
  if (!dirty || confirm('Clear everything you typed?\n要清空所有已填写的内容吗？')) clearForm();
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
  if (!data.app) return setStatus('Please choose an app. 请选择应用。', 'error'), select.focus();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return setStatus('Please enter a valid email. 请输入有效的电子邮箱。', 'error'), form.email.focus();
  if (!data.title) return setStatus('Please add a title. 请填写标题。', 'error'), form.title.focus();
  if (!data.details) return setStatus('Please describe your request. 请填写详细说明。', 'error'), form.details.focus();

  submitBtn.disabled = true;
  setStatus('Sending… 正在发送…');
  try {
    await api('submit', data);
    if (typeof gtag === 'function') gtag('event', 'feature_request', { app: data.app });
    clearForm();
    setStatus('Thanks! Your request has been sent. 谢谢！你的建议已发送。', 'ok');
  } catch (e) {
    setStatus(`Sorry, it didn't send. 发送失败。${e.message}`, 'error');
  } finally {
    submitBtn.disabled = false;
  }
});

loadApps();
