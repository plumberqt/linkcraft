(function () {
  'use strict';
  if (window.self !== window.top) return;

  function findComposerEditor() {
    const directSelectors = [
      '.share-box-v2__modal .ql-editor',
      '.share-creation-state__text-editor .ql-editor',
      '.share-box .ql-editor',
      '.share-box [contenteditable="true"].ProseMirror',
      '[role="dialog"] .ql-editor[contenteditable="true"]',
      '[role="dialog"] .ProseMirror[contenteditable="true"]'
    ];
    for (const sel of directSelectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }

    const interop = document.querySelector('[data-testid="interop-iframe"]');
    if (interop) {
      try {
        const doc = interop.contentDocument;
        if (doc) {
          const modal = doc.querySelector('.artdeco-modal, [role="dialog"]') || doc;
          const editor = modal.querySelector('.ql-editor, .ProseMirror[contenteditable="true"], [contenteditable="true"]');
          if (editor) return editor;
        }
      } catch {
        // Cross-origin iframe guard
      }
    }
    return null;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function setRichEditorContent(editor, text) {
    if (!editor) return false;
    editor.focus();

    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      editor.value = text;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    const lines = String(text || '').split(/\r?\n/);
    const html = lines
      .map((line) => (line.trim() === '' ? '<p><br></p>' : `<p>${escapeHtml(line)}</p>`))
      .join('');

    editor.innerHTML = html;
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  document.addEventListener('linkcraft:bridge-set-composer', (ev) => {
    const text = ev?.detail?.text ?? '';
    const editor = findComposerEditor();
    const ok = setRichEditorContent(editor, text);
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-composer-result', {
      detail: { success: ok }
    }));
  });

  document.addEventListener('linkcraft:bridge-get-composer', () => {
    const editor = findComposerEditor();
    document.dispatchEvent(new CustomEvent('linkcraft:bridge-composer-content', {
      detail: {
        available: !!editor,
        text: editor ? (editor.innerText || editor.value || '').trim() : ''
      }
    }));
  });

  document.addEventListener('linkcraft:insert-text', (ev) => {
    const { targetId, text } = ev?.detail || {};
    if (!targetId) return;
    const target = document.querySelector(`[data-linkcraft-target="${targetId}"]`);
    const ok = setRichEditorContent(target, text);
    document.dispatchEvent(new CustomEvent('linkcraft:insert-text-result', {
      detail: { targetId, success: ok }
    }));
  });
})();
