// Web app URL of the Google Apps Script backend (apps-script/Code.gs), ending in /exec.
// The admin's email address lives in the script, never in this site.
export const API_URL = 'https://script.google.com/macros/s/AKfycbyXmgMizsv86p0iOm3XljKOXcpGHtVrF1_PEg8VpdjPYkNJr9ou41HOJSnLrc7kw3YX/exec';

// GET for public reads, POST as text/plain so the browser skips the CORS preflight
// (Apps Script web apps don't answer OPTIONS).
export async function api(action, data) {
  if (!API_URL) throw new Error('The form backend is not set up yet.');
  const res = data
    ? await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...data }) })
    : await fetch(`${API_URL}?action=${encodeURIComponent(action)}`);
  const out = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }));
  if (!out.ok) throw new Error(out.error || 'Something went wrong.');
  return out;
}
