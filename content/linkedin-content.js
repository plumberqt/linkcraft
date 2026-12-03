(function () {
  'use strict';
  if (window.self !== window.top) return;

  const host = window.location.host;
  if (host !== 'www.linkedin.com' && host !== 'linkedin.com') return;

  const { getSettings } = globalThis.LinkCraftStorage;
  const Skills = globalThis.LinkCraftSkills;
  const Drawer = globalThis.LinkCraftDrawer;

  let observer = null;
  let activePopover = null;
  let selectionHost = null;
  let currentSettings = null;
  let lastUrl = location.href;

  const ANY_EDITOR_SELECTOR = [
    '.comments-comment-box-comment__text-editor .ql-editor',
    '.comments-comment-box [contenteditable="true"]',
    '[data-view-name="comment-box"] [contenteditable="true"]',
    '.msg-form__contenteditable',
    '.msg-form [contenteditable="true"]',
    '.msg-form__msg-content-container [contenteditable="true"]',
    '.tiptap.ProseMirror[contenteditable="true"]',
    '.ProseMirror[contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    '[role="textbox"][contenteditable="true"]',
    '.msg-form textarea'
  ].join(', ');

  function findFirst(rootEl, selectors) {
    if (!rootEl) return null;
    for (const sel of selectors) {
      try {
        const hit = rootEl.querySelector(sel);
        if (hit) return hit;
      } catch {
        // ignore invalid selector
      }
    }
    return null;
  }

  function classifyEditor(editor) {
    if (!editor || !editor.isConnected) return null;
    if (editor.closest('#linkcraft-drawer-host, [data-linkcraft-popover], .share-box, .share-box-v2__modal, .share-creation-state__text-editor, .article-editor-content, .article-editor-headline, .search-global-typeahead')) {
      return null;
    }

    const rect = editor.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;

    const aria = ((editor.getAttribute('aria-label') || '') + ' ' +
      (editor.getAttribute('aria-placeholder') || '') + ' ' +
      (editor.getAttribute('data-placeholder') || '') + ' ' +
      (editor.getAttribute('placeholder') || '')).toLowerCase();

    const isDm = Boolean(
      editor.closest('.msg-form, .msg-convo-wrapper, .msg-overlay-conversation-bubble, [class*="msg-form"]') ||
      location.pathname.includes('/messaging') ||
      location.pathname.includes('/sales/inbox') ||
      aria.includes('write a message') ||
      aria.includes('message…')
    );

    if (isDm) {
      return { kind: 'dm', isReply: false };
    }

    const isComment = Boolean(
      editor.closest('.comments-comment-box, .comments-comment-box__form, .comments-comment-texteditor, [data-view-name="comment-box"], [class*="comment"]') ||
      aria.includes('comment') ||
      aria.includes('reply') ||
      editor.closest('.feed-shared-update-v2, [data-view-name="feed-full-update"], [data-urn], .feed-shared-update-detail-viewer')
    );

    if (!isComment) return null;

    const isReply = Boolean(
      editor.closest('.comments-reply-item, .comments-comment-item__replies-list, [data-view-name*="reply"]') ||
      aria.includes('reply')
    );

    return { kind: 'comment', isReply };
  }

  function scrapeLinkedInPost(contextNode) {
    const postCard = contextNode.closest('.feed-shared-update-v2, [data-urn], [data-view-name="feed-full-update"], .feed-shared-update-detail-viewer, article, [role="article"]')
      || contextNode;

    const textSelectors = [
      'div.update-components-update-v2__commentary',
      '.feed-shared-update-v2__description',
      '.feed-shared-inline-show-more-text',
      'span[data-testid="expandable-text-box"]',
      '[data-view-name="feed-update-text"]',
      'div[dir="ltr"]'
    ];
    let postText = '';
    for (const sel of textSelectors) {
      const el = postCard.querySelector(sel);
      if (el && el.innerText?.trim().length > 15 && !el.closest('[contenteditable="true"]')) {
        postText = el.innerText.trim();
        break;
      }
    }

    const authorSelectors = [
      '.update-components-actor__title span[aria-hidden="true"]',
      '.feed-shared-actor__name',
      '.update-components-actor__name'
    ];
    let authorName = '';
    for (const sel of authorSelectors) {
      const el = postCard.querySelector(sel);
      if (el && el.textContent?.trim()) {
        authorName = el.textContent.trim();
        break;
      }
    }

    const topComments = Array.from(postCard.querySelectorAll('.comments-comment-item__main-content, [data-view-name="comment-commentary"]'))
      .slice(0, 5)
      .map((n) => n.innerText?.trim())
      .filter(Boolean);

    let parentComment = '';
    let parentCommenter = '';
    const commentItem = contextNode.closest('.comments-comment-item, .comments-reply-item, [componentkey^="expanded"]');
    if (commentItem && commentItem !== postCard) {
      const cText = commentItem.querySelector('.comments-comment-item__main-content, [data-view-name="comment-commentary"], [data-view-name="comment-reply-commentary"]');
      const cAuthor = commentItem.querySelector('.comments-post-meta__name-text span[aria-hidden="true"], .comments-post-meta__actor-link, a[href*="/in/"]');
      if (cText && !cText.contains(contextNode)) parentComment = cText.innerText.trim();
      if (cAuthor) parentCommenter = cAuthor.textContent.trim();
    }

    return { postText, authorName, topComments, parentComment, parentCommenter, postCard };
  }

  function scrapeDMContext(dmRoot) {
    const convo = dmRoot.closest('.msg-convo-wrapper, .msg-overlay-conversation-bubble, main') || document;
    const msgs = Array.from(convo.querySelectorAll('.msg-s-event-listitem__body, .msg-s-message-group__meta + div, [class*="message-event"] p'))
      .slice(-10)
      .map((el) => el.innerText?.trim())
      .filter(Boolean);
    const recipient = convo.querySelector('.msg-entity-lockup__entity-title, .msg-overlay-bubble-header__title h2, .msg-thread__link-to-profile, h2')?.innerText?.trim() || '';
    return {
      threadText: msgs.join('\n'),
      recipientName: recipient
    };
  }

  function insertTextToEditor(editor, text) {
    if (!editor) return null;
    if (!editor.dataset.linkcraftTarget) {
      editor.dataset.linkcraftTarget = `lc-ed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    }
    const targetId = editor.dataset.linkcraftTarget;
    document.dispatchEvent(new CustomEvent('linkcraft:insert-text', {
      detail: { targetId, text }
    }));
    return targetId;
  }

  async function ensureCommentEditorForPost(postCard) {
    const selectors = [
      '.comments-comment-box-comment__text-editor .ql-editor',
      '.ql-editor[contenteditable="true"]',
      '.tiptap.ProseMirror[contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
      '[role="textbox"][contenteditable="true"]'
    ];
    let editor = findFirst(postCard, selectors);
    if (editor) return editor;

    const triggerBtn = postCard.querySelector(
      'button.comment-button, button[aria-label*="Comment" i], [data-view-name="comment-button"] button'
    );
    if (triggerBtn) triggerBtn.click();

    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 150));
      editor = findFirst(postCard, selectors);
      if (editor) return editor;
    }
    return null;
  }

  function closePopover() {
    if (activePopover) {
      if (activePopover.port) {
        try { activePopover.port.postMessage({ type: 'cancel' }); activePopover.port.disconnect(); } catch {}
      }
      activePopover.host.remove();
      activePopover = null;
    }
  }

  function openAssistantPopover({ anchorEl, mode, editor, context }) {
    closePopover();
    const popHost = document.createElement('div');
    popHost.setAttribute('data-linkcraft-popover', 'true');
    const shadow = popHost.attachShadow({ mode: 'open' });

    const rect = anchorEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= 340
      ? Math.max(12, rect.bottom + 8)
      : Math.max(12, rect.top - 360);
    const left = Math.min(window.innerWidth - 395, Math.max(12, rect.left - 310));

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
      * { box-sizing: border-box; }
      .box {
        position: fixed; top: ${top}px; left: ${left}px; width: 380px; max-width: 94vw;
        background: #11131b; color: #f1f5f9; border: 1px solid #2b3042;
        border-radius: 12px; box-shadow: 0 14px 40px rgba(0,0,0,0.5);
        z-index: 2147483500; padding: 12px; display: flex; flex-direction: column; gap: 8px;
      }
      .hdr { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 700; }
      .hdr-actions { display: flex; gap: 6px; align-items: center; }
      .close, .keys-btn {
        background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 12px; padding: 2px 6px; border-radius: 6px;
      }
      .keys-btn:hover, .close:hover { background: #1e2230; color: #fff; }
      .presets { display: flex; flex-wrap: wrap; gap: 5px; }
      .pill {
        background: #1b1f2e; color: #e2e8f0; border: 1px solid #2f354a;
        border-radius: 99px; padding: 4px 9px; font-size: 11px; cursor: pointer; font-weight: 500;
      }
      .pill:hover { border-color: #6366f1; background: #23283c; }
      .analysis {
        background: #161a27; border: 1px solid #293047; border-radius: 8px;
        padding: 8px 10px; font-size: 11.5px; line-height: 1.45; color: #cbd5e1;
        max-height: 135px; overflow-y: auto; white-space: pre-wrap; display: none;
      }
      input, textarea {
        width: 100%; background: #181b26; color: #f8fafc; border: 1px solid #2e3346;
        border-radius: 8px; padding: 7px 9px; font-size: 12px; font-family: inherit;
      }
      textarea { resize: vertical; line-height: 1.45; }
      .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
      .btn {
        background: #4f46e5; color: #fff; border: none; border-radius: 7px;
        padding: 6px 10px; font-size: 11.5px; font-weight: 600; cursor: pointer;
      }
      .btn-green { background: #059669; }
      .btn-sec { background: #222638; color: #cbd5e1; border: 1px solid #33394f; }
      .meta { font-size: 11px; color: #94a3b8; display: flex; justify-content: space-between; gap: 6px; }
      .key-warn { font-size: 11px; color: #fcd34d; cursor: pointer; text-decoration: underline; display: none; }
    `;

    const isReply = mode === 'comment' && Boolean(context.parentComment);
    const titleLabel = mode === 'dm'
      ? `✦ DM Reply${context.recipientName ? ` → ${context.recipientName}` : ''}`
      : mode === 'analyze'
        ? `✦ Analyze Post & Comment${context.authorName ? ` (${context.authorName})` : ''}`
        : isReply
          ? `✦ Reply${context.parentCommenter ? ` → ${context.parentCommenter}` : ' to Comment'}`
          : '✦ Comment Craft';

    const presets = mode === 'dm'
      ? [
          { id: 'warm', label: '👋 Warm Follow-Up', instruction: 'Write a friendly, brief follow-up with a natural low-friction question.' },
          { id: 'direct', label: '🎯 Direct Next Step', instruction: 'Write a crisp 2-sentence reply proposing a concrete next step.' },
          { id: 'answer', label: '💬 Helpful Answer', instruction: 'Reply clearly and concisely addressing the other person\'s last message.' },
          { id: 'decline', label: '🙏 Polite Pass', instruction: 'Politely decline while keeping the relationship warm and concise.' }
        ]
      : (currentSettings?.commentPresets || globalThis.LinkCraftStorage.DEFAULT_COMMENT_PRESETS).map((p) => ({
          id: p.id,
          label: `${p.icon || ''} ${p.label}`.trim(),
          instruction: p.instruction
        }));

    const analysisBox = document.createElement('div');
    analysisBox.className = 'analysis';

    const customInput = document.createElement('input');
    customInput.placeholder = 'Optional custom instruction + Enter...';

    const previewBox = document.createElement('textarea');
    previewBox.rows = 4;
    previewBox.placeholder = 'Click any tone pill above to generate directly (no login needed)...';

    const metaRow = document.createElement('div');
    metaRow.className = 'meta';
    const metaText = document.createElement('span');
    metaText.textContent = mode === 'dm' ? 'DM Ready · Zero Login' : '2026 Comment Rules · Zero Login';

    const keyWarnLink = document.createElement('span');
    keyWarnLink.className = 'key-warn';
    keyWarnLink.textContent = 'Add API Key →';
    keyWarnLink.addEventListener('click', () => chrome.runtime.sendMessage({ action: 'openOptions' }));
    metaRow.append(metaText, keyWarnLink);

    const startStream = (messages, statField, onStreamDone) => {
      if (activePopover?.port) {
        try { activePopover.port.disconnect(); } catch {}
      }
      keyWarnLink.style.display = 'none';
      const port = chrome.runtime.connect({ name: 'linkcraft-stream' });
      if (activePopover) activePopover.port = port;
      port.onMessage.addListener((msg) => {
        if (msg.type === 'chunk') {
          onStreamDone(msg.text, false);
        } else if (msg.type === 'done') {
          onStreamDone(msg.text, true);
        } else if (msg.type === 'error') {
          if (msg.error.includes('NO_API_KEY')) {
            metaText.textContent = 'No BYOK API key set yet.';
            keyWarnLink.style.display = 'inline';
          } else {
            metaText.textContent = msg.error;
          }
        }
      });
      port.postMessage({
        type: 'generate',
        payload: { messages, statField, options: { maxTokens: 450, temperature: 0.7 } }
      });
    };

    const runPrompt = (instruction) => {
      const existingDraft = editor ? (editor.innerText || editor.value || '').trim() : '';
      const voice = currentSettings?.voiceProfile;
      const messages = mode === 'dm'
        ? Skills.buildDMMessages({ ...context, existingDraft, instruction, voice })
        : Skills.buildCommentMessages({ ...context, existingDraft, instruction, voice });

      const statField = mode === 'dm' ? 'dmsGenerated' : (isReply ? 'repliesGenerated' : 'commentsGenerated');
      metaText.textContent = 'Generating...';
      previewBox.value = '';

      startStream(messages, statField, (txt, done) => {
        if (!done) {
          previewBox.value = txt;
          return;
        }
        const finalOut = voice?.strictHumanizer !== false ? Skills.humanizeText(txt, { strict: true }) : txt;
        previewBox.value = finalOut;
        const audit = Skills.auditHumanizer(finalOut);
        metaText.textContent = `${finalOut.length} chars · Humanizer ${audit.humanScore}/100`;
        chrome.runtime.sendMessage({
          action: 'logActivity',
          entry: { kind: statField.replace('Generated', ''), summary: finalOut.slice(0, 75) }
        });
      });
    };

    const runAnalyzeAndSuggest = () => {
      analysisBox.style.display = 'block';
      analysisBox.textContent = 'Analyzing post hook, gaps, and comments...';
      const voice = currentSettings?.voiceProfile;
      const messages = Skills.buildPostAnalysisMessages({ ...context, voice });
      startStream(messages, 'postsAnalyzed', (txt, done) => {
        analysisBox.textContent = txt;
        if (done) {
          const m = txt.match(/SUGGESTED COMMENT:\s*([\s\S]+)$/i);
          if (m && m[1]) {
            const cleaned = Skills.humanizeText(m[1].trim(), { strict: voice?.strictHumanizer !== false });
            previewBox.value = cleaned;
            const audit = Skills.auditHumanizer(cleaned);
            metaText.textContent = `Analyzed · Suggested ${cleaned.length}c (Human ${audit.humanScore}/100)`;
          } else {
            metaText.textContent = 'Analysis complete.';
          }
        }
      });
    };

    customInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && customInput.value.trim()) {
        e.preventDefault();
        runPrompt(customInput.value.trim());
      }
    });

    const box = document.createElement('div');
    box.className = 'box';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = titleLabel;
    const hdrActions = document.createElement('div');
    hdrActions.className = 'hdr-actions';
    const keysBtn = document.createElement('button');
    keysBtn.className = 'keys-btn';
    keysBtn.type = 'button';
    keysBtn.textContent = '⚙ Keys';
    keysBtn.addEventListener('click', () => chrome.runtime.sendMessage({ action: 'openOptions' }));
    const closeBtn = document.createElement('button');
    closeBtn.className = 'close';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', closePopover);
    hdrActions.append(keysBtn, closeBtn);
    hdr.append(titleSpan, hdrActions);

    const presetWrap = document.createElement('div');
    presetWrap.className = 'presets';
    if (mode === 'analyze') {
      const analyzeBtn = document.createElement('button');
      analyzeBtn.className = 'pill';
      analyzeBtn.style.cssText = 'border-color:#6366f1;color:#c4b5fd;font-weight:700;';
      analyzeBtn.type = 'button';
      analyzeBtn.textContent = '🔍 Analyze + Suggest';
      analyzeBtn.addEventListener('click', runAnalyzeAndSuggest);
      presetWrap.appendChild(analyzeBtn);
    }
    for (const p of presets) {
      const btn = document.createElement('button');
      btn.className = 'pill';
      btn.type = 'button';
      btn.textContent = p.label;
      btn.addEventListener('click', () => runPrompt(p.instruction));
      presetWrap.appendChild(btn);
    }

    const actions = document.createElement('div');
    actions.className = 'row';

    const resolveTargetEditor = async () => {
      if (editor && document.body.contains(editor)) return editor;
      if (context.postCard) return ensureCommentEditorForPost(context.postCard);
      return null;
    };

    const insertBtn = document.createElement('button');
    insertBtn.className = 'btn';
    insertBtn.type = 'button';
    insertBtn.textContent = 'Insert';
    insertBtn.addEventListener('click', async () => {
      if (!previewBox.value.trim()) return;
      const targetEd = await resolveTargetEditor();
      if (!targetEd) {
        metaText.textContent = 'Click inside the comment box first, or click Copy.';
        return;
      }
      insertTextToEditor(targetEd, previewBox.value.trim());
      closePopover();
    });

    const submitBtn = document.createElement('button');
    submitBtn.className = 'btn btn-green';
    submitBtn.type = 'button';
    submitBtn.textContent = mode === 'dm' ? 'Send DM' : (isReply ? 'Send Reply' : 'Post Comment');
    submitBtn.addEventListener('click', async () => {
      const text = previewBox.value.trim();
      if (!text) return;
      const targetEd = await resolveTargetEditor();
      if (!targetEd) {
        metaText.textContent = 'Click Copy if input box is unavailable.';
        return;
      }
      const targetId = insertTextToEditor(targetEd, text);
      setTimeout(() => {
        document.dispatchEvent(new CustomEvent('linkcraft:submit-target', {
          detail: { targetId, kind: mode === 'dm' ? 'dm' : 'comment' }
        }));
        closePopover();
      }, 220);
    });

    const scrubBtn = document.createElement('button');
    scrubBtn.className = 'btn btn-sec';
    scrubBtn.type = 'button';
    scrubBtn.textContent = 'V3 Scrub';
    scrubBtn.addEventListener('click', () => {
      previewBox.value = Skills.humanizeText(previewBox.value, { strict: true });
      const audit = Skills.auditHumanizer(previewBox.value);
      metaText.textContent = `${previewBox.value.length} chars · Humanizer ${audit.humanScore}/100`;
    });

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn btn-sec';
    copyBtn.type = 'button';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(previewBox.value);
      metaText.textContent = 'Copied to clipboard.';
    });

    actions.append(insertBtn, submitBtn, scrubBtn, copyBtn);
    box.append(hdr, presetWrap, analysisBox, customInput, previewBox, metaRow, actions);
    shadow.append(style, box);
    document.body.appendChild(popHost);

    activePopover = { host: popHost, port: null };
  }

  function createCompactIconButton(title, onClick) {
    const hostSpan = document.createElement('span');
    hostSpan.className = 'linkcraft-icon-anchor';
    hostSpan.style.cssText = 'position:absolute;right:8px;top:6px;z-index:999;display:inline-flex;pointer-events:auto;';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.textContent = '✦';
    btn.style.cssText = [
      'width:26px',
      'height:26px',
      'border-radius:999px',
      'border:none',
      'background:linear-gradient(135deg,#4f46e5,#7c3aed)',
      'color:#ffffff',
      'font-size:14px',
      'line-height:1',
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'cursor:pointer',
      'box-shadow:0 2px 8px rgba(79,70,229,0.45)',
      'transition:transform 0.12s ease'
    ].join(';');

    btn.addEventListener('mouseenter', () => { btn.style.transform = 'scale(1.08)'; });
    btn.addEventListener('mouseleave', () => { btn.style.transform = 'scale(1)'; });
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(btn);
    });

    hostSpan.appendChild(btn);
    return hostSpan;
  }

  function createPillButton(title, label, darkBg, onClick) {
    const wrap = document.createElement('span');
    wrap.className = 'linkcraft-wand-wrap';
    wrap.style.cssText = 'display:inline-flex;align-items:center;';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = title;
    btn.textContent = label;
    btn.style.cssText = [
      darkBg ? 'background:#1e2230;border:1px solid #333a52' : 'background:linear-gradient(135deg,#4f46e5,#7c3aed);border:none',
      'color:#fff',
      'border-radius:999px',
      'padding:4px 10px',
      'font-size:11px',
      'font-weight:700',
      'cursor:pointer',
      'line-height:1.2'
    ].join(';');
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(btn);
    });
    wrap.appendChild(btn);
    return wrap;
  }

  function injectEditorCompactIcons() {
    if (!currentSettings?.extensionEnabled) return;

    document.querySelectorAll(ANY_EDITOR_SELECTOR).forEach((editor) => {
      const info = classifyEditor(editor);
      if (!info) return;

      if (info.kind === 'dm' && currentSettings.features?.linkedinMessages === false) return;
      if (info.kind === 'comment' && currentSettings.features?.linkedinComments === false) return;

      const wrapper = info.kind === 'dm'
        ? (editor.closest('.msg-form__msg-content-container, .msg-form__contenteditable-container') || editor.parentElement)
        : (editor.closest('.comments-comment-texteditor, [data-view-name="comment-box"], .comments-comment-box__form') || editor.parentElement);

      if (!wrapper || wrapper.querySelector(':scope > .linkcraft-icon-anchor')) return;
      const prevAnchor = wrapper.querySelector('.linkcraft-icon-anchor');
      if (prevAnchor) return;

      if (getComputedStyle(wrapper).position === 'static') {
        wrapper.style.position = 'relative';
      }

      const title = info.kind === 'dm'
        ? 'Generate DM reply with LinkCraft'
        : (info.isReply ? 'Generate reply with LinkCraft' : 'Generate comment with LinkCraft');

      const iconBtn = createCompactIconButton(title, (btn) => {
        const context = info.kind === 'dm'
          ? scrapeDMContext(wrapper)
          : scrapeLinkedInPost(editor);
        openAssistantPopover({
          anchorEl: btn,
          mode: info.kind === 'dm' ? 'dm' : 'comment',
          editor,
          context
        });
      });

      if (info.kind === 'dm') {
        iconBtn.style.right = '10px';
        iconBtn.style.top = '8px';
      }
      wrapper.appendChild(iconBtn);
    });
  }

  function injectPostActionBars() {
    if (!currentSettings?.extensionEnabled || currentSettings.features?.linkedinFeedAnalyze === false) return;
    document.querySelectorAll('.feed-shared-update-v2, [data-view-name="feed-full-update"]').forEach((card) => {
      if (card.querySelector('.linkcraft-feed-bar')) return;
      const socialBar = card.querySelector('.feed-shared-social-action-bar, [data-view-name="feed-social-actions"]');
      if (!socialBar || !socialBar.parentElement) return;

      const bar = document.createElement('div');
      bar.className = 'linkcraft-feed-bar';
      bar.style.cssText = 'display:flex;gap:8px;align-items:center;padding:5px 12px 2px;flex-wrap:wrap;';

      const analyzeBtn = createPillButton('Analyze post & draft 2026 comment', '✦ Analyze & Comment', false, (btn) => {
        const context = scrapeLinkedInPost(card);
        openAssistantPopover({ anchorEl: btn, mode: 'analyze', editor: null, context });
      });

      const hookBtn = createPillButton('Extract reusable hook template', '✦ Extract Hook', true, () => {
        const ctx = scrapeLinkedInPost(card);
        Drawer.openHookWithPost(ctx.postText || '');
      });

      bar.append(analyzeBtn, hookBtn);
      socialBar.parentElement.insertBefore(bar, socialBar);
    });
  }

  function setupSelectionToolbar() {
    document.addEventListener('mouseup', () => {
      if (selectionHost) {
        selectionHost.remove();
        selectionHost = null;
      }
      if (!currentSettings?.extensionEnabled || currentSettings.features?.linkedinSelectionBar === false) return;

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const selectedText = sel.toString().trim();
      if (selectedText.length < 12) return;

      const anchorNode = sel.anchorNode?.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
      if (!anchorNode || !anchorNode.closest('[contenteditable="true"], .ql-editor, .ProseMirror')) return;

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect || rect.width === 0) return;

      const hostEl = document.createElement('div');
      const shadow = hostEl.attachShadow({ mode: 'open' });
      const top = Math.max(8, rect.top - 40);
      const left = Math.min(window.innerWidth - 330, Math.max(8, rect.left));

      const bar = document.createElement('div');
      bar.style.cssText = `position:fixed;top:${top}px;left:${left}px;z-index:2147483500;background:#11131b;border:1px solid #2e3447;border-radius:99px;padding:4px 8px;display:flex;gap:5px;box-shadow:0 6px 20px rgba(0,0,0,0.4);font-family:Inter,sans-serif;`;

      const modes = [
        { id: 'humanize', label: 'Humanize' },
        { id: 'hook', label: 'Fix Hook' },
        { id: 'tighten', label: 'Tighten' },
        { id: 'casual', label: 'Casual' }
      ];

      for (const m of modes) {
        const b = document.createElement('button');
        b.textContent = m.label;
        b.style.cssText = 'background:#1e2230;color:#e2e8f0;border:none;border-radius:99px;padding:4px 9px;font-size:11px;font-weight:600;cursor:pointer;';
        b.addEventListener('mousedown', (ev) => ev.preventDefault());
        b.addEventListener('click', () => {
          b.textContent = '...';
          const port = chrome.runtime.connect({ name: 'linkcraft-stream' });
          port.onMessage.addListener((msg) => {
            if (msg.type === 'done') {
              const out = Skills.humanizeText(msg.text, { strict: true });
              try {
                document.execCommand('insertText', false, out);
              } catch {
                navigator.clipboard.writeText(out);
              }
              if (selectionHost) { selectionHost.remove(); selectionHost = null; }
            } else if (msg.type === 'error') {
              b.textContent = 'Err';
            }
          });
          port.postMessage({
            type: 'generate',
            payload: {
              messages: Skills.buildRewriteMessages({ text: selectedText, mode: m.id, voice: currentSettings?.voiceProfile }),
              options: { maxTokens: 450, temperature: 0.65 }
            }
          });
        });
        bar.appendChild(b);
      }

      shadow.appendChild(bar);
      document.body.appendChild(hostEl);
      selectionHost = hostEl;
    });
  }

  async function consumePendingAction() {
    const res = await chrome.storage.local.get(['linkcraftPendingAction']);
    const pending = res?.linkcraftPendingAction;
    if (!pending) return;

    if (pending.kind === 'post' && pending.text) {
      setTimeout(() => {
        document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-composer', { detail: { text: pending.text } }));
      }, 1200);
      await chrome.storage.local.remove(['linkcraftPendingAction']);
    } else if (pending.kind === 'article' && location.pathname.includes('/article')) {
      setTimeout(() => {
        document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-article', {
          detail: { headline: pending.headline || '', body: pending.body || '' }
        }));
      }, 1400);
      await chrome.storage.local.remove(['linkcraftPendingAction']);
    }
  }

  function scanPage() {
    injectPostActionBars();
    injectEditorCompactIcons();
    if (currentSettings?.extensionEnabled && currentSettings.features?.linkedinDrawer !== false) {
      Drawer.ensureDrawerMounted();
    } else {
      Drawer.destroyDrawer();
    }
  }

  async function init() {
    currentSettings = await getSettings();
    scanPage();
    setupSelectionToolbar();
    consumePendingAction();

    let debounceTimer = null;
    observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(scanPage, 200);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('focusin', () => setTimeout(injectEditorCompactIcons, 80), true);
    document.addEventListener('click', () => setTimeout(injectEditorCompactIcons, 180), true);

    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        closePopover();
        setTimeout(() => {
          scanPage();
          consumePendingAction();
        }, 450);
      }
    }, 500);

    chrome.storage.onChanged.addListener(async (changes) => {
      if (changes.linkcraftSettings) {
        currentSettings = await getSettings();
        scanPage();
      }
    });

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.action === 'toggleDrawer') {
        Drawer.toggleDrawer(msg.open);
        sendResponse({ ok: true });
      } else if (msg?.action === 'openDrawerTab') {
        Drawer.toggleDrawer(true);
        Drawer.setActiveTab(msg.tab || 'write');
        sendResponse({ ok: true });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
