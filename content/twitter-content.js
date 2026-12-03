(function () {
  'use strict';

  const host = window.location.host;
  if (host !== 'x.com' && host !== 'twitter.com' && host !== 'www.twitter.com') return;

  const { getSettings, DEFAULT_X_PRESETS } = globalThis.LinkCraftStorage;
  const Skills = globalThis.LinkCraftSkills;

  const TEXTAREA_SEL = '[data-testid="tweetTextarea_0"]';
  const TWEET_ARTICLE_SEL = 'article[role="article"]';
  const TWEET_TEXT_SEL = '[data-testid="tweetText"]';
  const USER_NAME_SEL = '[data-testid="User-Name"]';

  let menuHost = null;
  let activeEditor = null;
  let activePort = null;
  let selectedIdx = 0;

  function scrapeThread(editorEl) {
    const scope = editorEl.closest('[role="dialog"]') || editorEl.closest('main') || document.body;
    const articles = Array.from(scope.querySelectorAll(TWEET_ARTICLE_SEL));
    return articles.slice(-5).map((art) => {
      const nameRaw = art.querySelector(USER_NAME_SEL)?.textContent || '';
      const atIdx = nameRaw.lastIndexOf('@');
      const author = atIdx === -1 ? nameRaw.trim() : nameRaw.slice(0, atIdx).trim();
      const handleMatch = nameRaw.match(/@(\w+)/);
      return {
        author,
        handle: handleMatch ? handleMatch[1] : '',
        text: art.querySelector(TWEET_TEXT_SEL)?.textContent?.trim() || ''
      };
    }).filter((t) => t.text);
  }

  function closeMenu() {
    if (activePort) {
      try { activePort.postMessage({ type: 'cancel' }); activePort.disconnect(); } catch {}
      activePort = null;
    }
    if (menuHost) {
      menuHost.remove();
      menuHost = null;
    }
    activeEditor = null;
  }

  async function renderSlashMenu(editorEl, query) {
    const settings = await getSettings();
    if (!settings.extensionEnabled || !settings.features?.twitterSlashMenu) return;

    const allPresets = settings.twitterPresets?.length ? settings.twitterPresets : DEFAULT_X_PRESETS;
    const q = (query || '').trim().toLowerCase();
    const filtered = q
      ? allPresets.filter((p) => p.slug.toLowerCase().includes(q) || p.prompt.toLowerCase().includes(q))
      : allPresets;

    if (!menuHost) {
      menuHost = document.createElement('div');
      menuHost.setAttribute('data-linkcraft-x-menu', 'true');
      menuHost.attachShadow({ mode: 'open' });
      document.body.appendChild(menuHost);
    }

    activeEditor = editorEl;
    selectedIdx = Math.min(selectedIdx, Math.max(0, filtered.length - 1));

    const rect = editorEl.getBoundingClientRect();
    const shadow = menuHost.shadowRoot;
    shadow.innerHTML = '';

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
      .panel {
        position: fixed; top: ${Math.min(window.innerHeight - 280, rect.bottom + 6)}px;
        left: ${Math.min(window.innerWidth - 330, Math.max(12, rect.left))}px;
        width: 315px; background: #151821; color: #f1f5f9;
        border: 1px solid #2f3341; border-radius: 12px;
        box-shadow: 0 12px 32px rgba(0,0,0,0.45); z-index: 2147483500; overflow: hidden;
      }
      .hdr { padding: 8px 12px; font-size: 11px; font-weight: 700; color: #a5b4fc; border-bottom: 1px solid #252936; }
      .item { display: flex; gap: 8px; align-items: center; padding: 8px 12px; cursor: pointer; font-size: 12.5px; }
      .item:hover, .item.active { background: rgba(99,102,241,0.18); }
      .desc { font-size: 11px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .status { padding: 10px 12px; font-size: 12px; color: #cbd5e1; }
    `;

    const panel = document.createElement('div');
    panel.className = 'panel';
    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    hdr.textContent = '✦ LinkCraft X Reply (Esc to close)';
    panel.appendChild(hdr);

    const triggerGenerate = (styleInstruction, customInstruction = '') => {
      panel.innerHTML = '';
      panel.appendChild(hdr);
      const status = document.createElement('div');
      status.className = 'status';
      status.textContent = 'Streaming reply...';
      panel.appendChild(status);

      const thread = scrapeThread(editorEl);
      const messages = Skills.buildXReplyMessages({
        thread,
        styleInstruction,
        customInstruction,
        voice: settings.voiceProfile
      });

      activePort = chrome.runtime.connect({ name: 'linkcraft-stream' });
      activePort.onMessage.addListener((msg) => {
        if (msg.type === 'chunk') {
          status.textContent = msg.text;
        } else if (msg.type === 'done') {
          const clean = Skills.humanizeText(msg.text, { strict: true });
          if (!editorEl.dataset.linkcraftReplyTarget) {
            editorEl.dataset.linkcraftReplyTarget = `lc-x-${Date.now()}`;
          }
          document.dispatchEvent(new CustomEvent('linkcraft:insertTweetReply', {
            detail: { text: clean, targetId: editorEl.dataset.linkcraftReplyTarget }
          }));
          closeMenu();
        } else if (msg.type === 'error') {
          status.textContent = msg.error;
        }
      });

      activePort.postMessage({
        type: 'generate',
        payload: {
          messages,
          statField: 'xRepliesGenerated',
          options: { maxTokens: 200, temperature: 0.72 }
        }
      });
    };

    if (filtered.length === 0 && q) {
      const customItem = document.createElement('div');
      customItem.className = 'item active';
      customItem.textContent = `Generate with "${query}" (Enter)`;
      customItem.addEventListener('mousedown', (e) => {
        e.preventDefault();
        triggerGenerate('Write a sharp, conversational reply matching the custom instruction.', query);
      });
      panel.appendChild(customItem);
    } else {
      filtered.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = `item ${idx === selectedIdx ? 'active' : ''}`;
        const label = document.createElement('strong');
        label.textContent = `${p.icon || ''} ${p.slug}`;
        const desc = document.createElement('span');
        desc.className = 'desc';
        desc.textContent = p.prompt;
        row.append(label, desc);
        row.addEventListener('mousedown', (e) => {
          e.preventDefault();
          triggerGenerate(p.prompt, '');
        });
        panel.appendChild(row);
      });
    }

    shadow.append(style, panel);
  }

  document.addEventListener('input', (e) => {
    const editor = e.target?.closest?.(TEXTAREA_SEL);
    if (!editor) return;
    const text = (editor.textContent || '').trim();
    if (text.startsWith('/')) {
      renderSlashMenu(editor, text.slice(1));
    } else if (menuHost) {
      closeMenu();
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!menuHost || !activeEditor) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
    }
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (!menuHost) return;
    if (e.target === menuHost || (activeEditor && activeEditor.contains(e.target))) return;
    closeMenu();
  }, true);
})();
