import { renderMarkdown } from './markdown.js';

// Wraps a textarea with a Bold / Italic / Underline / Link toolbar and a preview tab.
export function setupEditor(root) {
  const textarea = root.querySelector('textarea');
  const preview = root.querySelector('.md-preview');
  const tabs = root.querySelectorAll('[data-tab]');

  const marks = { bold: '**', italic: '*', underline: '++' };

  function wrap(mark, placeholder) {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const selected = value.slice(s, e) || placeholder;
    const before = value.slice(0, s);
    const after = value.slice(e);
    // Toggle off if the selection is already wrapped.
    if (before.endsWith(mark) && after.startsWith(mark) && value.slice(s, e)) {
      textarea.value = before.slice(0, -mark.length) + selected + after.slice(mark.length);
      textarea.setSelectionRange(s - mark.length, e - mark.length);
    } else {
      textarea.value = before + mark + selected + mark + after;
      textarea.setSelectionRange(s + mark.length, s + mark.length + selected.length);
    }
    textarea.focus();
    textarea.dispatchEvent(new Event('input'));
  }

  function link() {
    const { selectionStart: s, selectionEnd: e, value } = textarea;
    const text = value.slice(s, e) || 'link text 链接文字';
    let url = window.prompt('Link address 链接地址 (https://…)', 'https://');
    if (!url || url === 'https://') return textarea.focus();
    if (!/^(https?:\/\/|mailto:)/i.test(url)) url = 'https://' + url;
    const md = `[${text}](${url})`;
    textarea.value = value.slice(0, s) + md + value.slice(e);
    textarea.setSelectionRange(s + 1, s + 1 + text.length);
    textarea.focus();
    textarea.dispatchEvent(new Event('input'));
  }

  function run(cmd) {
    if (cmd === 'link') return link();
    wrap(marks[cmd], cmd);
  }

  root.querySelectorAll('[data-cmd]').forEach((btn) =>
    btn.addEventListener('click', () => run(btn.dataset.cmd)));

  textarea.addEventListener('keydown', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const key = ev.key.toLowerCase();
    const cmd = { b: 'bold', i: 'italic', u: 'underline', k: 'link' }[key];
    if (cmd) { ev.preventDefault(); run(cmd); }
  });

  function showTab(name) {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    const isPreview = name === 'preview';
    if (isPreview) {
      preview.innerHTML = textarea.value.trim()
        ? renderMarkdown(textarea.value)
        : '<p class="muted">Nothing to preview yet. 还没有内容。</p>';
    }
    preview.hidden = !isPreview;
    textarea.hidden = isPreview;
    root.querySelectorAll('[data-cmd]').forEach((b) => (b.disabled = isPreview));
  }
  tabs.forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));

  return { reset: () => showTab('write') };
}
