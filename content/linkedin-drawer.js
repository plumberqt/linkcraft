(function (root) {
  'use strict';

  const { getSettings, saveSettings } = root.LinkCraftStorage;
  const Skills = root.LinkCraftSkills;

  let hostEl = null;
  let shadow = null;
  let isOpen = false;
  let activeTab = 'write';
  let activePort = null;
  let momentumInterval = null;
  let momentumRemainingSec = 0;

  const STATE = {
    topic: '',
    formulaId: 'F7',
    angleId: '',
    goalFilter: 'all',
    postDraft: '',
    articleTopic: '',
    articleHeadline: '',
    articleBody: '',
    lastExtractedPost: '',
    extractedOutput: ''
  };

  const DRAWER_CSS = `
    :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
    * { box-sizing: border-box; }
    .lc-pill {
      position: fixed; right: 0; top: 42%; transform: translateY(-50%);
      z-index: 2147483000; background: linear-gradient(135deg, #4f46e5, #7c3aed);
      color: #fff; border: none; border-radius: 12px 0 0 12px;
      padding: 12px 10px; cursor: pointer; font-weight: 700; font-size: 12px;
      writing-mode: vertical-rl; text-orientation: mixed; letter-spacing: 0.5px;
      box-shadow: -4px 4px 16px rgba(79,70,229,0.35); transition: transform 0.15s ease;
    }
    .lc-pill:hover { transform: translateY(-50%) translateX(-2px); }
    .lc-drawer {
      position: fixed; top: 0; right: 0; width: 425px; max-width: 96vw; height: 100vh;
      z-index: 2147483001; background: #0f1117; color: #f3f4f6;
      border-left: 1px solid #262936; box-shadow: -8px 0 32px rgba(0,0,0,0.45);
      display: none; flex-direction: column;
    }
    .lc-drawer.open { display: flex; }
    .lc-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 11px 16px; border-bottom: 1px solid #262936;
      background: linear-gradient(180deg, #161925, #0f1117);
    }
    .lc-brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; }
    .lc-badge {
      font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 99px;
      background: rgba(124,58,237,0.22); color: #c4b5fd; border: 1px solid rgba(124,58,237,0.4);
    }
    .lc-conn-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 7px 16px; background: #141824; border-bottom: 1px solid #232838; font-size: 11.5px;
    }
    .lc-conn-ok { color: #34d399; font-weight: 600; display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lc-conn-off { color: #fbbf24; font-weight: 600; }
    .lc-icon-btn {
      background: transparent; border: 1px solid #2d3242; color: #cbd5e1;
      border-radius: 7px; padding: 4px 8px; cursor: pointer; font-size: 11.5px; white-space: nowrap;
    }
    .lc-icon-btn:hover { background: #1e2230; color: #fff; }
    .lc-tabs {
      display: grid; grid-template-columns: repeat(5, 1fr);
      gap: 4px; padding: 8px 10px; border-bottom: 1px solid #262936; background: #131620;
    }
    .lc-tab {
      background: transparent; border: none; color: #94a3b8; font-size: 11.5px; font-weight: 600;
      padding: 7px 3px; border-radius: 7px; cursor: pointer; text-align: center;
    }
    .lc-tab.active { background: #4f46e5; color: #fff; }
    .lc-body { flex: 1; overflow-y: auto; padding: 13px 15px; display: flex; flex-direction: column; gap: 11px; }
    .lc-label { font-size: 11px; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 4px; display: block; }
    .lc-input, .lc-select, .lc-textarea {
      width: 100%; background: #181b26; color: #f1f5f9; border: 1px solid #2d3242;
      border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit;
    }
    .lc-textarea { resize: vertical; line-height: 1.45; }
    .lc-input:focus, .lc-select:focus, .lc-textarea:focus { outline: none; border-color: #6366f1; }
    .lc-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .lc-btn {
      background: #4f46e5; color: #fff; border: none; border-radius: 8px;
      padding: 7px 11px; font-size: 12px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    }
    .lc-btn:hover { background: #4338ca; }
    .lc-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .lc-btn-sec { background: #222638; color: #e2e8f0; border: 1px solid #33394f; }
    .lc-btn-sec:hover { background: #2c3148; }
    .lc-btn-green { background: #059669; color: #fff; }
    .lc-btn-green:hover { background: #047857; }
    .lc-card {
      background: #161925; border: 1px solid #262b3d; border-radius: 10px; padding: 10px 12px;
      font-size: 12px; line-height: 1.45;
    }
    .lc-note { font-size: 11px; color: #a5b4fc; background: rgba(79,70,229,0.12); border: 1px solid rgba(99,102,241,0.25); padding: 7px 9px; border-radius: 8px; line-height: 1.4; }
    .lc-chips { display: flex; flex-wrap: wrap; gap: 5px; }
    .lc-chip {
      font-size: 11px; padding: 4px 8px; border-radius: 99px; border: 1px solid #33394f;
      background: #1a1e2e; color: #cbd5e1; cursor: pointer;
    }
    .lc-chip.active { background: #4f46e5; border-color: #6366f1; color: #fff; }
    .lc-score-ring {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 12px; border-radius: 10px; background: #181c2b; border: 1px solid #2d3348;
    }
    .lc-score-num { font-size: 24px; font-weight: 800; }
    .lc-ok { color: #34d399; }
    .lc-bad { color: #f87171; }
    .lc-warn { color: #fbbf24; }
    .lc-check-item { display: flex; gap: 6px; font-size: 11.5px; margin-bottom: 6px; }
    .lc-fold-box {
      background: #11131b; border: 1px dashed #334155; border-radius: 8px; padding: 8px 10px;
      font-size: 12px; color: #cbd5e1; white-space: pre-wrap; line-height: 1.4;
    }
    .lc-status { font-size: 11px; color: #94a3b8; min-height: 16px; }
    .lc-act-row { padding: 6px 0; border-bottom: 1px solid #222638; font-size: 11.5px; display: flex; justify-content: space-between; gap: 8px; }
  `;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== null && v !== undefined) node.setAttribute(k, v);
    }
    for (const c of Array.isArray(children) ? children : [children]) {
      if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else if (c) node.appendChild(c);
    }
    return node;
  }

  function streamGenerate(payload, { onChunk, onDone, onError, onStatus }) {
    if (activePort) {
      try { activePort.disconnect(); } catch {}
    }
    const port = chrome.runtime.connect({ name: 'linkcraft-stream' });
    activePort = port;
    port.onMessage.addListener((msg) => {
      if (msg.type === 'status' && onStatus) onStatus(msg);
      else if (msg.type === 'chunk' && onChunk) onChunk(msg);
      else if (msg.type === 'done') {
        activePort = null;
        if (onDone) onDone(msg);
      } else if (msg.type === 'error') {
        activePort = null;
        if (onError) onError(msg.error);
      } else if (msg.type === 'cancelled') {
        activePort = null;
      }
    });
    port.postMessage({ type: 'generate', payload });
    return () => {
      try { port.postMessage({ type: 'cancel' }); port.disconnect(); } catch {}
      if (activePort === port) activePort = null;
    };
  }

  function bridgeRequest(reqEvent, resEvent, detail = {}) {
    return new Promise((resolve) => {
      const handler = (ev) => {
        document.removeEventListener(resEvent, handler);
        resolve(ev?.detail || { success: false });
      };
      document.addEventListener(resEvent, handler);
      document.dispatchEvent(new CustomEvent(reqEvent, { detail }));
      setTimeout(() => {
        document.removeEventListener(resEvent, handler);
        resolve({ success: false });
      }, 650);
    });
  }

  function grabFirstFeedPostText() {
    const candidates = [
      '.feed-shared-update-v2__description',
      'div.update-components-update-v2__commentary',
      'span[data-testid="expandable-text-box"]',
      '[data-view-name="feed-update-text"]'
    ];
    for (const sel of candidates) {
      const node = document.querySelector(sel);
      if (node && node.innerText?.trim().length > 30) {
        return node.innerText.trim();
      }
    }
    return '';
  }

  async function renderConnectionBanner() {
    if (!shadow) return;
    const bar = shadow.getElementById('lc-conn-bar');
    if (!bar) return;
    bar.innerHTML = '';

    const settings = await getSettings();
    const auth = settings.linkedinAuth || {};
    const connected = auth.sessionStatus && auth.sessionStatus !== 'disconnected';
    const label = auth.member?.name
      ? `${auth.sessionStatus === 'oauth_connected' ? 'OAuth + Session' : 'Connected'}: ${auth.member.name}`
      : 'Connected to LinkedIn';

    if (connected) {
      bar.append(
        el('span', { className: 'lc-conn-ok' }, `● ${label}`),
        el('div', { className: 'lc-row' }, [
          el('button', {
            className: 'lc-icon-btn',
            type: 'button',
            onClick: () => {
              document.dispatchEvent(new CustomEvent('linkcraft:request-session-sync'));
              setTimeout(renderConnectionBanner, 500);
            }
          }, 'Sync'),
          el('button', {
            className: 'lc-icon-btn',
            type: 'button',
            onClick: () => chrome.runtime.sendMessage({ action: 'openOptions' })
          }, 'Account')
        ])
      );
    } else {
      bar.append(
        el('span', { className: 'lc-conn-off' }, '○ LinkedIn not synced'),
        el('button', {
          className: 'lc-btn',
          style: 'padding:4px 10px;font-size:11px;',
          type: 'button',
          onClick: () => chrome.runtime.sendMessage({ action: 'openLinkedInLogin' }, () => setTimeout(renderConnectionBanner, 600))
        }, 'Connect LinkedIn')
      );
    }
  }

  async function renderTabContent(container) {
    container.innerHTML = '';
    const settings = await getSettings();

    if (activeTab === 'write') {
      const goals = ['all', 'comments', 'saves', 'reposts', 'likes'];
      const filteredFormulas = STATE.goalFilter === 'all'
        ? Skills.HOOK_FORMULAS
        : Skills.HOOK_FORMULAS.filter((f) => f.goals.includes(STATE.goalFilter));

      if (!filteredFormulas.some((f) => f.id === STATE.formulaId) && filteredFormulas.length > 0) {
        STATE.formulaId = filteredFormulas[0].id;
      }
      const selectedFormula = Skills.HOOK_FORMULAS.find((f) => f.id === STATE.formulaId) || Skills.HOOK_FORMULAS[0];

      const topicInput = el('textarea', {
        className: 'lc-textarea',
        rows: '3',
        placeholder: 'Rough idea, story, or metric...'
      });
      topicInput.value = STATE.topic;
      topicInput.addEventListener('input', (e) => { STATE.topic = e.target.value; });

      const goalChips = el('div', { className: 'lc-chips' }, goals.map((g) => el('button', {
        className: `lc-chip ${STATE.goalFilter === g ? 'active' : ''}`,
        type: 'button',
        onClick: () => { STATE.goalFilter = g; renderTabContent(container); }
      }, g.toUpperCase())));

      const formulaSelect = el('select', { className: 'lc-select' }, filteredFormulas.map((f) => {
        const opt = el('option', { value: f.id }, `${f.id} — ${f.name} (${f.goals.join('/')})`);
        if (f.id === STATE.formulaId) opt.selected = true;
        return opt;
      }));
      formulaSelect.addEventListener('change', (e) => {
        STATE.formulaId = e.target.value;
        renderTabContent(container);
      });

      const angleSelect = el('select', { className: 'lc-select' }, [
        el('option', { value: '' }, 'No Founder Angle (General Post)'),
        ...Skills.FOUNDER_ANGLES.map((a) => {
          const o = el('option', { value: a.id }, `${a.id} — ${a.name}`);
          if (a.id === STATE.angleId) o.selected = true;
          return o;
        })
      ]);
      angleSelect.addEventListener('change', (e) => { STATE.angleId = e.target.value; });

      const draftBox = el('textarea', {
        className: 'lc-textarea',
        rows: '8',
        placeholder: 'Generated LinkedIn post appears here...'
      });
      draftBox.value = STATE.postDraft;
      draftBox.addEventListener('input', (e) => { STATE.postDraft = e.target.value; });

      const statusEl = el('div', { className: 'lc-status' });

      const genBtn = el('button', {
        className: 'lc-btn',
        type: 'button',
        onClick: async () => {
          if (!STATE.topic.trim()) {
            statusEl.textContent = 'Enter a topic or rough idea first.';
            return;
          }
          genBtn.disabled = true;
          statusEl.textContent = 'Drafting with 2026 LinkedIn rules...';
          const freshSettings = await getSettings();
          const messages = Skills.buildPostMessages({
            topic: STATE.topic,
            formulaId: STATE.formulaId,
            angleId: STATE.angleId,
            voice: freshSettings.voiceProfile
          });

          streamGenerate(
            { messages, statField: 'postsDrafted', options: { maxTokens: 1000, temperature: 0.72 } },
            {
              onStatus: (ev) => { statusEl.textContent = `Streaming via ${ev.provider} (${ev.model})...`; },
              onChunk: (ev) => {
                STATE.postDraft = ev.text;
                draftBox.value = ev.text;
              },
              onDone: (ev) => {
                genBtn.disabled = false;
                if (freshSettings.voiceProfile?.strictHumanizer !== false) {
                  STATE.postDraft = Skills.humanizeText(ev.text, { strict: true });
                  draftBox.value = STATE.postDraft;
                }
                const g = Skills.gradePost(STATE.postDraft);
                statusEl.textContent = `Ready · Grade ${g.grade} (${g.score}/100) · ${g.charCount} chars`;
                chrome.runtime.sendMessage({
                  action: 'saveDraftToHistory',
                  entry: { type: 'post', formula: STATE.formulaId, text: STATE.postDraft, score: g.score }
                });
              },
              onError: (err) => {
                genBtn.disabled = false;
                statusEl.textContent = err;
              }
            }
          );
        }
      }, 'Generate Draft');

      const scrubBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => {
          STATE.postDraft = Skills.humanizeText(draftBox.value, { strict: true });
          draftBox.value = STATE.postDraft;
          const g = Skills.gradePost(STATE.postDraft);
          statusEl.textContent = `V3 Scrubbed · Human Score ${g.humanAudit.humanScore}/100`;
        }
      }, 'V3 Scrub');

      const insertBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: async () => {
          const text = draftBox.value.trim();
          if (!text) return;
          const res = await bridgeRequest('linkcraft:bridge-set-composer', 'linkcraft:bridge-set-composer-result', { text });
          if (res.success) {
            statusEl.textContent = 'Inserted into LinkedIn post composer!';
          } else {
            chrome.runtime.sendMessage({
              action: 'openLinkedInSurface',
              url: 'https://www.linkedin.com/feed/?shareActive=true',
              pendingAction: { kind: 'post', text }
            });
            statusEl.textContent = 'Opening LinkedIn post composer with draft...';
          }
        }
      }, 'Insert to Post');

      const publishBtn = el('button', {
        className: 'lc-btn lc-btn-green',
        type: 'button',
        onClick: async () => {
          const text = draftBox.value.trim();
          if (!text) return;
          const fresh = await getSettings();
          if (fresh.linkedinAuth?.sessionStatus === 'oauth_connected' && fresh.linkedinAuth?.oauth?.accessToken) {
            publishBtn.disabled = true;
            statusEl.textContent = 'Publishing via LinkedIn OAuth API...';
            chrome.runtime.sendMessage({ action: 'publishLinkedInOAuth', text }, (resp) => {
              publishBtn.disabled = false;
              statusEl.textContent = resp?.ok ? `Published via OAuth (${resp.postId})!` : `API error: ${resp?.error}`;
            });
            return;
          }
          const setRes = await bridgeRequest('linkcraft:bridge-set-composer', 'linkcraft:bridge-set-composer-result', { text });
          if (setRes.success) {
            const subRes = await bridgeRequest('linkcraft:bridge-submit-composer', 'linkcraft:bridge-submit-composer-result');
            if (subRes.success) {
              chrome.runtime.sendMessage({ action: 'bumpStat', field: 'postsPublished' });
              chrome.runtime.sendMessage({ action: 'logActivity', entry: { kind: 'post_published', summary: text.slice(0, 90) } });
              statusEl.textContent = 'Posted to LinkedIn!';
            } else {
              statusEl.textContent = 'Inserted into composer — review & click Post.';
            }
          } else {
            statusEl.textContent = 'Open the LinkedIn "Start a post" box first (or connect OAuth in Account).';
          }
        }
      }, 'Publish Post');

      container.append(
        el('div', {}, [el('label', { className: 'lc-label' }, 'Topic / Concrete Material'), topicInput]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Target Engagement Goal'), goalChips]),
        el('div', {}, [el('label', { className: 'lc-label' }, '2026 Hook Formula (F1–F20)'), formulaSelect]),
        el('div', { className: 'lc-note' }, `${selectedFormula.id}: ${selectedFormula.reachNote}`),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Founder Angle (Optional)'), angleSelect]),
        el('div', { className: 'lc-row' }, [genBtn, scrubBtn, insertBtn, publishBtn]),
        statusEl,
        draftBox
      );
    } else if (activeTab === 'article') {
      const topicIn = el('textarea', { className: 'lc-textarea', rows: '3', placeholder: 'Article topic, thesis & key data points...' });
      topicIn.value = STATE.articleTopic;
      topicIn.addEventListener('input', (e) => { STATE.articleTopic = e.target.value; });

      const headIn = el('input', { className: 'lc-input', value: STATE.articleHeadline, placeholder: 'Article Headline (<=75 chars)' });
      headIn.addEventListener('input', (e) => { STATE.articleHeadline = e.target.value; });

      const bodyIn = el('textarea', { className: 'lc-textarea', rows: '9', placeholder: 'Full LinkedIn article draft / outline / headline options...' });
      bodyIn.value = STATE.articleBody;
      bodyIn.addEventListener('input', (e) => { STATE.articleBody = e.target.value; });

      const statusEl = el('div', { className: 'lc-status' });

      const runArticle = async (mode) => {
        statusEl.textContent = `Generating article (${mode})...`;
        const fresh = await getSettings();
        const messages = Skills.buildArticleMessages({
          topic: STATE.articleTopic,
          headline: STATE.articleHeadline,
          mode,
          existingText: STATE.articleBody,
          voice: fresh.voiceProfile
        });
        streamGenerate(
          { messages, statField: 'articlesDrafted', options: { maxTokens: 1600, temperature: 0.68 } },
          {
            onChunk: (ev) => { STATE.articleBody = ev.text; bodyIn.value = ev.text; },
            onDone: (ev) => {
              STATE.articleBody = fresh.voiceProfile?.strictHumanizer !== false
                ? Skills.humanizeText(ev.text, { strict: true })
                : ev.text;
              bodyIn.value = STATE.articleBody;
              statusEl.textContent = `Article ready (${STATE.articleBody.length} chars).`;
              chrome.runtime.sendMessage({ action: 'logActivity', entry: { kind: `article_${mode}`, summary: (STATE.articleHeadline || STATE.articleTopic || STATE.articleBody).slice(0, 80) } });
            },
            onError: (err) => { statusEl.textContent = err; }
          }
        );
      };

      const insertArticleBtn = el('button', {
        className: 'lc-btn lc-btn-green',
        type: 'button',
        onClick: async () => {
          const res = await bridgeRequest('linkcraft:bridge-set-article', 'linkcraft:bridge-set-article-result', {
            headline: STATE.articleHeadline,
            body: bodyIn.value
          });
          if (res.success) {
            statusEl.textContent = 'Inserted into LinkedIn Article Editor!';
          } else {
            chrome.runtime.sendMessage({
              action: 'openLinkedInSurface',
              url: 'https://www.linkedin.com/article/new/',
              pendingAction: { kind: 'article', headline: STATE.articleHeadline, body: bodyIn.value }
            });
            statusEl.textContent = 'Opening LinkedIn Article Editor with draft queued...';
          }
        }
      }, 'Open / Insert Article');

      container.append(
        el('div', { className: 'lc-note' }, 'Write long-form LinkedIn Articles & Newsletters and push directly into /article/new/.'),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Article Topic / Material'), topicIn]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Headline'), headIn]),
        el('div', { className: 'lc-row' }, [
          el('button', { className: 'lc-btn lc-btn-sec', type: 'button', onClick: () => runArticle('headlines') }, '5 Headlines'),
          el('button', { className: 'lc-btn lc-btn-sec', type: 'button', onClick: () => runArticle('outline') }, 'Outline'),
          el('button', { className: 'lc-btn', type: 'button', onClick: () => runArticle('full') }, 'Full Article'),
          insertArticleBtn
        ]),
        statusEl,
        bodyIn
      );
    } else if (activeTab === 'grader') {
      const inputArea = el('textarea', {
        className: 'lc-textarea',
        rows: '7',
        placeholder: 'Paste or draft a LinkedIn post to score against 2026 360Brew + Humanizer heuristics...'
      });
      inputArea.value = STATE.postDraft;

      const reportBox = el('div', { style: 'display:flex;flex-direction:column;gap:10px;' });

      const renderReport = (txt) => {
        reportBox.innerHTML = '';
        const res = Skills.gradePost(txt);
        const colorCls = res.score >= 80 ? 'lc-ok' : res.score >= 60 ? 'lc-warn' : 'lc-bad';

        reportBox.append(
          el('div', { className: 'lc-score-ring' }, [
            el('div', {}, [
              el('div', { className: `lc-score-num ${colorCls}` }, `${res.score}/100 (${res.grade})`),
              el('div', { style: 'font-size:11px;color:#94a3b8;' }, `${res.charCount} chars · ${res.words} words · Human ${res.humanAudit.humanScore}/100`)
            ]),
            el('button', {
              className: 'lc-btn lc-btn-sec',
              type: 'button',
              onClick: () => {
                STATE.postDraft = Skills.humanizeText(inputArea.value, { strict: true });
                inputArea.value = STATE.postDraft;
                renderReport(STATE.postDraft);
              }
            }, 'Auto-Scrub V3')
          ]),
          el('div', {}, [
            el('label', { className: 'lc-label' }, 'Mobile Fold Preview (~140 chars before "...see more")'),
            el('div', { className: 'lc-fold-box' }, res.foldPreview.mobile || '(empty)')
          ]),
          el('div', { className: 'lc-card' }, [
            el('label', { className: 'lc-label' }, '2026 Algorithm Checks'),
            ...res.checks.map((c) => el('div', { className: 'lc-check-item' }, [
              el('span', { className: c.ok ? 'lc-ok' : 'lc-bad' }, c.ok ? '✓' : '✕'),
              el('span', {}, `${c.label}: ${c.detail}`)
            ]))
          ])
        );

        if (res.humanAudit.findings.length > 0) {
          reportBox.append(
            el('div', { className: 'lc-card' }, [
              el('label', { className: 'lc-label' }, 'V3 Humanizer Flags'),
              ...res.humanAudit.findings.map((f) => el('div', { className: 'lc-check-item' }, [
                el('span', { className: f.severity === 'high' ? 'lc-bad' : 'lc-warn' }, '!'),
                el('span', {}, `${f.category}: ${f.detail}`)
              ]))
            ])
          );
        }
      };

      inputArea.addEventListener('input', (e) => {
        STATE.postDraft = e.target.value;
        renderReport(STATE.postDraft);
      });

      const pullComposerBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: async () => {
          const c = await bridgeRequest('linkcraft:bridge-get-composer', 'linkcraft:bridge-composer-content');
          if (c.text) {
            STATE.postDraft = c.text;
            inputArea.value = c.text;
            renderReport(c.text);
          }
        }
      }, 'Pull from Composer');

      const timerLabel = el('span', { style: 'font-size:11px;color:#cbd5e1;' },
        momentumRemainingSec > 0 ? `Momentum: ${Math.floor(momentumRemainingSec / 60)}m ${momentumRemainingSec % 60}s` : '60m Post-Publish Window');

      const timerBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => {
          if (momentumInterval) {
            clearInterval(momentumInterval);
            momentumInterval = null;
            momentumRemainingSec = 0;
            timerLabel.textContent = '60m Post-Publish Window';
            return;
          }
          momentumRemainingSec = 60 * 60;
          momentumInterval = setInterval(() => {
            momentumRemainingSec = Math.max(0, momentumRemainingSec - 1);
            timerLabel.textContent = momentumRemainingSec > 0
              ? `Reply Window: ${Math.floor(momentumRemainingSec / 60)}m ${momentumRemainingSec % 60}s`
              : '60m Window Complete';
            if (momentumRemainingSec === 0) {
              clearInterval(momentumInterval);
              momentumInterval = null;
            }
          }, 1000);
        }
      }, 'Start 60m Momentum');

      container.append(el('div', { className: 'lc-row' }, [pullComposerBtn, timerBtn]), timerLabel, inputArea, reportBox);
      renderReport(STATE.postDraft);
    } else if (activeTab === 'hooks') {
      const sampleInput = el('textarea', {
        className: 'lc-textarea',
        rows: '6',
        placeholder: 'Paste a viral LinkedIn post or click "Grab Feed Post"...'
      });
      sampleInput.value = STATE.lastExtractedPost;
      sampleInput.addEventListener('input', (e) => { STATE.lastExtractedPost = e.target.value; });

      const outBox = el('textarea', { className: 'lc-textarea', rows: '10', placeholder: 'Extracted hook pattern & reusable template...' });
      outBox.value = STATE.extractedOutput;
      const statusEl = el('div', { className: 'lc-status' });

      const grabBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => {
          const txt = grabFirstFeedPostText();
          if (txt) {
            STATE.lastExtractedPost = txt;
            sampleInput.value = txt;
            statusEl.textContent = 'Captured top visible feed post.';
          } else {
            statusEl.textContent = 'No feed post detected — paste text manually.';
          }
        }
      }, 'Grab Feed Post');

      const extractBtn = el('button', {
        className: 'lc-btn',
        type: 'button',
        onClick: () => {
          if (!sampleInput.value.trim()) {
            statusEl.textContent = 'Paste or grab a post first.';
            return;
          }
          extractBtn.disabled = true;
          statusEl.textContent = 'Extracting hook skeleton...';
          const messages = Skills.buildHookExtractMessages({ postText: sampleInput.value });
          streamGenerate(
            { messages, options: { maxTokens: 700, temperature: 0.4 } },
            {
              onChunk: (ev) => { STATE.extractedOutput = ev.text; outBox.value = ev.text; },
              onDone: () => { extractBtn.disabled = false; statusEl.textContent = 'Done.'; },
              onError: (err) => { extractBtn.disabled = false; statusEl.textContent = err; }
            }
          );
        }
      }, 'Extract Hook');

      container.append(
        el('div', { className: 'lc-note' }, 'Use "✦ Extract Hook" on any feed post or paste text here to reverse-engineer its hook skeleton.'),
        el('div', { className: 'lc-row' }, [grabBtn, extractBtn]),
        sampleInput,
        statusEl,
        outBox
      );
    } else if (activeTab === 'voice') {
      const vp = settings.voiceProfile || {};
      const roleIn = el('input', { className: 'lc-input', value: vp.role || '', placeholder: 'e.g., Founder building B2B workflow tools' });
      const audIn = el('input', { className: 'lc-input', value: vp.audience || '', placeholder: 'e.g., Engineering leaders & SaaS founders' });
      const toneIn = el('textarea', { className: 'lc-textarea', rows: '2', placeholder: 'Voice & rhythm preferences...' });
      toneIn.value = vp.toneNotes || '';
      const storyIn = el('textarea', { className: 'lc-textarea', rows: '4', placeholder: 'Real metrics, projects, stories & wins you can truthfully cite...' });
      storyIn.value = vp.storyBank || '';

      const strictToggle = el('input', { type: 'checkbox' });
      strictToggle.checked = vp.strictHumanizer !== false;
      const statusEl = el('div', { className: 'lc-status' });

      const saveBtn = el('button', {
        className: 'lc-btn',
        type: 'button',
        onClick: async () => {
          await saveSettings({
            voiceProfile: {
              role: roleIn.value.trim(),
              audience: audIn.value.trim(),
              toneNotes: toneIn.value.trim(),
              storyBank: storyIn.value.trim(),
              strictHumanizer: strictToggle.checked
            }
          });
          statusEl.textContent = 'Voice Profile & Story Bank saved locally.';
        }
      }, 'Save Voice');

      const optsBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => chrome.runtime.sendMessage({ action: 'openOptions' })
      }, 'API Keys & OAuth');

      const recentActs = (settings.activityLog || []).slice(0, 8);
      const activityCard = el('div', { className: 'lc-card' }, [
        el('label', { className: 'lc-label' }, 'Recent LinkedIn Activity'),
        ...(recentActs.length === 0
          ? [el('div', { style: 'color:#94a3b8;font-size:11.5px;' }, 'No activity logged yet.')]
          : recentActs.map((a) => el('div', { className: 'lc-act-row' }, [
              el('span', {}, `${a.kind}: ${a.summary || ''}`),
              el('span', { style: 'color:#64748b;' }, (a.createdAt || '').slice(11, 16))
            ])))
      ]);

      container.append(
        el('div', {}, [el('label', { className: 'lc-label' }, 'Your Role'), roleIn]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Target Audience'), audIn]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Tone Guidelines'), toneIn]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Story Bank (Verified Facts Only)'), storyIn]),
        el('label', { style: 'display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;' }, [
          strictToggle,
          el('span', {}, 'Auto-apply V3 AI-Tell Scrubber on drafts')
        ]),
        el('div', { className: 'lc-row' }, [saveBtn, optsBtn]),
        statusEl,
        activityCard
      );
    }
  }

  function setActiveTab(tab) {
    activeTab = tab;
    if (!shadow) return;
    shadow.querySelectorAll('.lc-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    const body = shadow.getElementById('lc-drawer-body');
    if (body) renderTabContent(body);
  }

  function toggleDrawer(forceOpen) {
    ensureDrawerMounted();
    isOpen = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;
    const drawer = shadow.getElementById('lc-drawer');
    if (drawer) drawer.classList.toggle('open', isOpen);
    if (isOpen) {
      renderConnectionBanner();
      setActiveTab(activeTab);
    }
  }

  function ensureDrawerMounted() {
    if (hostEl && document.body.contains(hostEl)) return;
    hostEl = document.createElement('div');
    hostEl.id = 'linkcraft-drawer-host';
    shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = DRAWER_CSS;

    const pill = el('button', { className: 'lc-pill', type: 'button', onClick: () => toggleDrawer(true) }, '✦ LinkCraft');
    const drawer = el('aside', { id: 'lc-drawer', className: 'lc-drawer' }, [
      el('div', { className: 'lc-header' }, [
        el('div', { className: 'lc-brand' }, ['✦ LinkCraft', el('span', { className: 'lc-badge' }, '2026 Skills')]),
        el('div', { className: 'lc-row' }, [
          el('button', { className: 'lc-icon-btn', type: 'button', onClick: () => chrome.runtime.sendMessage({ action: 'openOptions' }) }, '⚙ Setup'),
          el('button', { className: 'lc-icon-btn', type: 'button', onClick: () => toggleDrawer(false) }, '✕')
        ])
      ]),
      el('div', { id: 'lc-conn-bar', className: 'lc-conn-bar' }),
      el('div', { className: 'lc-tabs' }, [
        el('button', { className: 'lc-tab active', 'data-tab': 'write', type: 'button', onClick: () => setActiveTab('write') }, 'Write'),
        el('button', { className: 'lc-tab', 'data-tab': 'article', type: 'button', onClick: () => setActiveTab('article') }, 'Article'),
        el('button', { className: 'lc-tab', 'data-tab': 'grader', type: 'button', onClick: () => setActiveTab('grader') }, 'Grader'),
        el('button', { className: 'lc-tab', 'data-tab': 'hooks', type: 'button', onClick: () => setActiveTab('hooks') }, 'Hooks'),
        el('button', { className: 'lc-tab', 'data-tab': 'voice', type: 'button', onClick: () => setActiveTab('voice') }, 'Voice')
      ]),
      el('div', { id: 'lc-drawer-body', className: 'lc-body' })
    ]);

    shadow.append(style, pill, drawer);
    document.body.appendChild(hostEl);
  }

  function destroyDrawer() {
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadow = null;
      isOpen = false;
    }
  }

  root.LinkCraftDrawer = {
    ensureDrawerMounted,
    destroyDrawer,
    toggleDrawer,
    setActiveTab,
    refreshConnectionBanner: renderConnectionBanner,
    openWithDraft(text, tab = 'grader') {
      STATE.postDraft = text || '';
      toggleDrawer(true);
      setActiveTab(tab);
    },
    openHookWithPost(text) {
      STATE.lastExtractedPost = text || '';
      STATE.extractedOutput = '';
      toggleDrawer(true);
      setActiveTab('hooks');
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
