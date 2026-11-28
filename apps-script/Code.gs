// FeatureReq · Google Apps Script backend
//
// Keeps the admin settings (which apps are shown, where requests go) in Script
// Properties and emails each request from your own Google account. Your email
// address never reaches the website.
//
// Setup:
//   1. script.google.com → New project → paste this whole file → Save.
//   2. Project Settings (gear) → Script Properties → add ADMIN_PASSWORD (your choice).
//      Optional: GITHUB_TOKEN (fine-grained, FeatureReq repo, Actions: read and write)
//      to make the admin page's "Rescan repos" button work.
//   3. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone.
//      Authorize when asked (it needs to send email as you).
//   4. Copy the Web app URL (…/exec) into js/config.js → API_URL.
//   Self-check: open URL?action=ping in a browser, it should show "ok": true.
//   After changing this code: Deploy → Manage deployments → edit → Version: New version.

const APPS_URL = 'https://mrwengkb.github.io/FeatureReq/apps.json';
const GITHUB_REPO = 'MrWengKB/FeatureReq';
const MAX_PER_SENDER_PER_HOUR = 5;
const MAX_PER_HOUR = 40;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function doGet(e) {
  return handle_((e && e.parameter) || {});
}

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (_) {}
  return handle_(req);
}

function handle_(req) {
  let out;
  try {
    out = route_(req);
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  const action = String(req.action || '');
  if (action === 'ping') return { ok: true, service: 'featurereq', passwordSet: !!props_().getProperty('ADMIN_PASSWORD') };
  if (action === 'apps') return { ok: true, enabled: settings_().enabled };
  if (action === 'submit') return submit_(req);

  checkPassword_(req.password);
  if (action === 'getSettings') return Object.assign({ ok: true }, settings_());
  if (action === 'saveSettings') return saveSettings_(req);
  if (action === 'rescan') return rescan_();
  throw new Error('Unknown action.');
}

function props_() {
  return PropertiesService.getScriptProperties();
}

function settings_() {
  const p = props_();
  const parse = (k) => { try { return JSON.parse(p.getProperty(k) || 'null'); } catch (_) { return null; } };
  return {
    enabled: parse('ENABLED_APPS') || [],
    known: parse('KNOWN_APPS'),
    email: p.getProperty('ADMIN_EMAIL') || Session.getEffectiveUser().getEmail() || '',
  };
}

function checkPassword_(given) {
  const real = props_().getProperty('ADMIN_PASSWORD');
  if (!real) throw new Error('Set ADMIN_PASSWORD in the Apps Script project settings first.');
  if (String(given || '') !== real) {
    Utilities.sleep(800); // slow down guessing
    const e = new Error('Wrong password.');
    throw e;
  }
}

function cleanList_(arr) {
  return Array.isArray(arr) ? arr.map(String).filter((s) => /^[\w.-]{1,100}$/.test(s)).slice(0, 500) : [];
}

function saveSettings_(req) {
  const email = String(req.email || '').trim();
  if (!EMAIL_RE.test(email)) throw new Error('Please enter a valid email.');
  props_().setProperties({
    ADMIN_EMAIL: email,
    ENABLED_APPS: JSON.stringify(cleanList_(req.enabled)),
    KNOWN_APPS: JSON.stringify(cleanList_(req.known)),
  });
  return Object.assign({ ok: true }, settings_());
}

function rescan_() {
  const token = props_().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Add a GITHUB_TOKEN script property to enable this. The scan also runs daily.');
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + GITHUB_REPO + '/actions/workflows/scan-apps.yml/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main' }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) throw new Error('GitHub answered ' + res.getResponseCode() + '.');
  return { ok: true };
}

function countUp_(key, max, message) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key) || 0) + 1;
  if (n > max) throw new Error(message);
  cache.put(key, String(n), 3600);
}

function appInfo_(id) {
  const cache = CacheService.getScriptCache();
  let raw = cache.get('apps.json');
  if (!raw) {
    try {
      raw = UrlFetchApp.fetch(APPS_URL, { muteHttpExceptions: true }).getContentText();
      cache.put('apps.json', raw, 300);
    } catch (_) { raw = '{}'; }
  }
  try { return (JSON.parse(raw).apps || []).find((a) => a.id === id) || null; } catch (_) { return null; }
}

function submit_(req) {
  if (req.website) return { ok: true }; // honeypot: pretend it worked

  const app = String(req.app || '').trim();
  const email = String(req.email || '').trim();
  const title = String(req.title || '').trim().replace(/[\r\n]+/g, ' ');
  const details = String(req.details || '').trim();

  if (!app || !title || !details) throw new Error('Please fill in every field.');
  if (!EMAIL_RE.test(email) || email.length > 200) throw new Error('Please enter a valid email.');
  if (title.length > 150 || details.length > 10000) throw new Error('That request is too long.');

  const s = settings_();
  if (s.enabled.indexOf(app) < 0) throw new Error('That app is not taking requests.');
  if (!s.email) throw new Error('The form is not set up yet.');

  const hour = Math.floor(Date.now() / 3600000);
  countUp_('all:' + hour, MAX_PER_HOUR, 'The form is busy. Please try again later.');
  countUp_('from:' + email.toLowerCase(), MAX_PER_SENDER_PER_HOUR, 'Too many requests. Please try again in an hour.');

  const info = appInfo_(app);
  const appName = info && info.name ? info.name : app;
  const appLine = info && info.repo ? '<a href="' + esc_(info.repo) + '">' + esc_(appName) + '</a>' : esc_(appName);

  const html = '<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1f2333">' +
    '<p style="margin:0 0 4px;color:#6b7080">New feature request for</p>' +
    '<h2 style="margin:0 0 16px">' + appLine + '</h2>' +
    '<p style="margin:0"><b>Title:</b> ' + esc_(title) + '</p>' +
    '<p style="margin:0 0 16px"><b>From:</b> <a href="mailto:' + esc_(email) + '">' + esc_(email) + '</a></p>' +
    '<div style="border-left:3px solid #4f46e5;padding:4px 14px;background:#f5f6fb">' + renderMarkdown_(details) + '</div>' +
    '<p style="margin-top:20px;color:#6b7080;font-size:13px">Reply to this email to answer the requester.</p></div>';
  const text = 'New feature request for ' + appName + '\n\nTitle: ' + title + '\nFrom: ' + email + '\n\n' + details + '\n';

  MailApp.sendEmail({
    to: s.email,
    replyTo: email,
    name: 'Feature Requests',
    subject: ('[' + appName + '] ' + title).slice(0, 200),
    body: text,
    htmlBody: html,
  });
  return { ok: true };
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Same subset as js/markdown.js: **bold**, *italic*, ++underline++, [text](url).
function renderMarkdown_(src) {
  let html = esc_(src.replace(/\r\n?/g, '\n'));
  html = html.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '<a href="$2">$1</a>');
  html = html.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\+\+([^\n]+?)\+\+/g, '<u>$1</u>');
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  return html.split(/\n{2,}/).map((p) => '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('');
}

// Run this once from the editor (select "authorize" → Run) if the deployment
// asks for permission again, or to send yourself a test email.
function authorize() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'FeatureReq test', 'Apps Script can send email.');
}
