(function () {
  'use strict';

  function findFiber(el) {
    if (!el) return null;
    for (const key of Object.keys(el)) {
      if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
        return el[key];
      }
    }
    return null;
  }

  function insertIntoDraftJs(el, text) {
    let fiber = findFiber(el);
    let steps = 0;
    while (fiber && steps < 25) {
      const props = fiber.memoizedProps;
      if (props && props.editorState && typeof props.onChange === 'function') {
        try {
          const es = props.editorState;
          const ctor = es.constructor;
          const currentContent = es.getCurrentContent();
          const ContentState = currentContent.constructor;
          if (typeof ContentState.createFromText === 'function' && typeof ctor.push === 'function') {
            const nextContent = ContentState.createFromText(text);
            let nextState = ctor.push(es, nextContent, 'insert-characters');
            if (typeof ctor.moveFocusToEnd === 'function') {
              nextState = ctor.moveFocusToEnd(nextState);
            }
            props.onChange(nextState);
            return true;
          }
        } catch {
          // Fall through to execCommand
        }
      }
      fiber = fiber.return;
      steps++;
    }
    return false;
  }

  function fallbackInsert(el, text) {
    el.focus();
    try {
      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
      const ok = document.execCommand('insertText', false, text);
      if (ok) return true;
    } catch {
      // ignore
    }
    el.textContent = text;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    return true;
  }

  document.addEventListener('linkcraft:insertTweetReply', (ev) => {
    const { text, targetId } = ev?.detail || {};
    if (!text) return;

    const target = (targetId && document.querySelector(`[data-linkcraft-reply-target="${targetId}"]`))
      || document.querySelector('[data-testid="tweetTextarea_0"]');
    if (!target) return;

    target.focus();
    const ok = insertIntoDraftJs(target, text) || fallbackInsert(target, text);
    document.dispatchEvent(new CustomEvent('linkcraft:insertTweetReplyResult', {
      detail: { targetId, success: ok }
    }));
  });
})();
