(function () {
  'use strict';
  if (window.self !== window.top) return;

  function getDocRoots() {
    const docs = [document];
    const interop = document.querySelector('[data-testid="interop-iframe"]');
    if (interop) {
      try {
        if (interop.contentDocument) docs.push(interop.contentDocument);
      } catch {
        // ignore cross-origin
      }
    }
    return docs;
  }

  function findComposerEditor() {
    const selectors = [
      '.share-box-v2__modal .ql-editor',
      '.share-creation-state__text-editor .ql-editor',
      '.share-box .ql-editor',
      '.share-box [contenteditable="true"].ProseMirror',
      '[role="dialog"] .ql-editor[contenteditable="true"]',
      '[role="dialog"] .ProseMirror[contenteditable="true"]',
      '.artdeco-modal .ql-editor[contenteditable="true"]'
    ];
    for (const doc of getDocRoots()) {
      for (const sel of selectors) {
        const el = doc.querySelector(sel);
        if (el) return { editor: el, doc };
      }
    }
    return null;
  }

  function findComposerSubmitButton(doc) {
    const selectors = [
      'button.share-actions__primary-action',
      '.share-box_actions button[type="submit"]',
      '.artdeco-modal button.artdeco-button--primary'
    ];
    for (const sel of selectors) {
      const btn = (doc || document).querySelector(sel);
      if (btn && !btn.disabled) {
        const txt = (btn.innerText || '').trim().toLowerCase();
        if (txt === 'post' || txt.includes('publish') || txt === 'done') return btn;
      }
    }
    return null;
  }

  function findArticleEditors() {
    const headlineSelectors = [
      '.article-editor-headline textarea',
      'textarea[placeholder*="Title" i]',
      '[data-testid="article-editor-headline"] textarea',
      'h1[contenteditable="true"]',
      'textarea[aria-label*="Headline" i]'
    ];
    const bodySelectors = [
      '.article-editor-content .ProseMirror[contenteditable="true"]',
      '.article-editor-content [contenteditable="true"]',
      '.reader-editor [contenteditable="true"]',
      'main .ProseMirror[contenteditable="true"]',
      'main .ql-editor[contenteditable="true"]'
    ];
    let headlineEl = null;
    let bodyEl = null;
    for (const doc of getDocRoots()) {
      if (!headlineEl) {
        for (const s of headlineSelectors) {
          const hit = doc.querySelector(s);
          if (hit) { headlineEl = hit; break; }
        }
      }
      if (!bodyEl) {
        for (const s of bodySelectors) {
          const hit = doc.querySelector(s);
          if (hit && hit !== headlineEl) { bodyEl = hit; break; }
        }
      }
    }
    return { headlineEl, bodyEl };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function markdownToSimpleHtml(text) {
    const lines = String(text || '').split(/\r?\n/);
    return lines
      .map((line) => {
        const t = line.trim();
        if (!t) return '<p><br></p>';
        if (t.startsWith('### ')) return `<h3>${escapeHtml(t.slice(4))}</h3>`;
        if (t.startsWith('## ')) return `<h2>${escapeHtml(t.slice(3))}</h2>`;
        if (t.startsWith('# ')) return `<h2>${escapeHtml(t.slice(2))}</h2>`;
        return `<p>${escapeHtml(line)}</p>`;
      })
      .join('');
  }

  function setRichEditorContent(editor, text, useMarkdownHeadings = false) {
    if (!editor) return false;
    editor.focus();

    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      const proto = editor.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(editor, text);
      else editor.value = text;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    // For comments/replies/DMs in ProseMirror/TipTap/Quill, execCommand keeps editor state in sync
    if (!useMarkdownHeadings) {
      try {
        const doc = editor.ownerDocument || document;
        const win = doc.defaultView || window;
        const sel = win.getSelection();
        const range = doc.createRange();
        range.selectNodeContents(editor);
        sel.removeAllRanges();
        sel.addRange(range);
        if (doc.execCommand('insertText', false, text)) {
          editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          editor.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
      } catch {
        // Fall back to direct HTML insertion below
      }
    }

    editor.innerHTML = useMarkdownHeadings
      ? markdownToSimpleHtml(text)
      : String(text || '').split(/\r?\n/).map((l) => (l.trim() === '' ? '<p><br></p>' : `<p>${escapeHtml(l)}</p>`)).join('');

    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  document.addEventListener('linkcraft:bridge-set-composer', (ev) => {
    const text = ev?.detail?.text ?? '';
    const found = findComposerEditor();
    const ok = found ? setRichEditorContent(found.editor, text, false) : false;
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-composer-result', {
      detail: { success: ok }
    }));
  });

  document.addEventListener('linkcraft:bridge-get-composer', () => {
    const found = findComposerEditor();
    const editor = found?.editor || null;
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-composer-content', {
      detail: {
        available: !!editor,
        text: editor ? (editor.innerText || editor.value || '').trim() : ''
      }
    }));
  });

  document.addEventListener('linkcraft:bridge-submit-composer', () => {
    const found = findComposerEditor();
    const btn = found ? findComposerSubmitButton(found.doc) : null;
    if (btn) btn.click();
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-submit-composer-result', {
      detail: { success: !!btn }
    }));
  });

  document.addEventListener('linkcraft:bridge-set-article', (ev) => {
    const { headline, body } = ev?.detail || {};
    const { headlineEl, bodyEl } = findArticleEditors();
    let ok = false;
    if (headline && headlineEl) {
      setRichEditorContent(headlineEl, headline, false);
      ok = true;
    }
    if (body && bodyEl) {
      setRichEditorContent(bodyEl, body, true);
      ok = true;
    }
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-article-result', {
      detail: { success: ok, hasHeadline: !!headlineEl, hasBody: !!bodyEl }
    }));
  });

  document.addEventListener('linkcraft:insert-text', (ev) => {
    const { targetId, text } = ev?.detail || {};
    if (!targetId) return;
    const target = document.querySelector(`[data-linkcraft-target="${targetId}"]`);
    const ok = setRichEditorContent(target, text, false);
    document.dispatchEvent(new CustomEvent('linkcraft:insert-text-result', {
      detail: { targetId, success: ok }
    }));
  });

  document.addEventListener('linkcraft:submit-target', (ev) => {
    const { targetId, kind } = ev?.detail || {};
    const target = document.querySelector(`[data-linkcraft-target="${targetId}"]`);
    if (!target) return;
    const form = target.closest('form, .comments-comment-box, .msg-form, [data-view-name="comment-box"]')
      || target.parentElement?.parentElement?.parentElement
      || target.parentElement;
    if (!form) return;

    const btnSelectors = kind === 'dm'
      ? ['.msg-form__send-button', '.msg-form__send-btn', 'button[aria-label*="Send" i]', 'button[type="submit"]']
      : ['.comments-comment-box__submit-button--cr', '.comments-comment-box__submit-button', 'button[type="submit"]'];

    let clicked = false;
    for (const sel of btnSelectors) {
      const btn = form.querySelector(sel);
      if (btn && !btn.disabled) {
        btn.click();
        clicked = true;
        break;
      }
    }
    if (!clicked && kind !== 'dm') {
      const btns = Array.from(form.querySelectorAll('button'));
      const commentBtn = btns.find((b) => !b.disabled && /^(comment|reply)$/i.test((b.innerText || '').trim()));
      if (commentBtn) {
        commentBtn.click();
        clicked = true;
      }
    }
    document.dispatchEvent(new CustomEvent('linkcraft:submit-target-result', {
      detail: { targetId, success: clicked }
    }));
  });
})();
