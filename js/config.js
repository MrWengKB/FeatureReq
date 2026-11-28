// Web app URL of the Google Apps Script backend (apps-script/Code.gs), ending in /exec.
// The admin's email address lives in the script, never in this site.
export const API_URL = 'https://script.google.com/macros/s/AKfycbyXmgMizsv86p0iOm3XljKOXcpGHtVrF1_PEg8VpdjPYkNJr9ou41HOJSnLrc7kw3YX/exec';

// GET for public reads, POST as text/plain so the browser skips the CORS preflight
// (Apps Script web apps don't answer OPTIONS).
export async function api(action, data) {
  if (!API_URL) throw new Error(zh('The form backend is not set up yet.'));
  const res = data
    ? await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...data }) })
    : await fetch(`${API_URL}?action=${encodeURIComponent(action)}`);
  const out = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }));
  if (!out.ok) throw new Error(zh(out.error || 'Something went wrong.'));
  return out;
}

// The backend answers in English; add the Chinese after each known message.
const ZH = {
  'The form backend is not set up yet.': '表单后台还没有设置好。',
  'Something went wrong.': '出了点问题。',
  'Please fill in every field.': '请填写所有栏目。',
  'Please enter a valid email.': '请输入有效的电子邮箱。',
  'That request is too long.': '内容太长了。',
  'That app is not taking requests.': '这个应用暂时不接受建议。',
  'The form is not set up yet.': '表单还没有设置好。',
  'The form is busy. Please try again later.': '表单太忙了，请稍后再试。',
  'Too many requests. Please try again in an hour.': '提交次数太多，请一小时后再试。',
  'Wrong password.': '密码错误。',
  'Unknown action.': '未知操作。',
  'Set ADMIN_PASSWORD in the Apps Script project settings first.': '请先在 Apps Script 项目设置里添加 ADMIN_PASSWORD。',
  'Add a GITHUB_TOKEN script property to enable this. The scan also runs daily.': '要使用这个按钮，请在脚本属性里添加 GITHUB_TOKEN。扫描每天也会自动运行。',
};
function zh(msg) {
  if (ZH[msg]) return `${msg} ${ZH[msg]}`;
  const m = /^GitHub answered (\d+)\.$/.exec(msg);
  return m ? `${msg} GitHub 返回 ${m[1]}。` : msg;
}
