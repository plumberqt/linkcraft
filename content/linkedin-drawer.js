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
    lastExtractedPost: '',
    extractedOutput: '',
    rewriteLoading: false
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
      position: fixed; top: 0; right: 0; width: 410px; max-width: 95vw; height: 100vh;
      z-index: 2147483001; background: #0f1117; color: #f3f4f6;
      border-left: 1px solid #262936; box-shadow: -8px 0 32px rgba(0,0,0,0.45);
      display: none; flex-direction: column;
    }
    .lc-drawer.open { display: flex; }
    .lc-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 12px 16px; border-bottom: 1px solid #262936;
      background: linear-gradient(180deg, #161925, #0f1117);
    }
    .lc-brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; }
    .lc-badge {
      font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 99px;
      background: rgba(124,58,237,0.22); color: #c4b5fd; border: 1px solid rgba(124,58,237,0.4);
    }
    .lc-icon-btn {
      background: transparent; border: 1px solid #2d3242; color: #cbd5e1;
      border-radius: 8px; padding: 4px 9px; cursor: pointer; font-size: 12px;
    }
    .lc-icon-btn:hover { background: #1e2230; color: #fff; }
    .lc-tabs {
      display: grid; grid-template-columns: repeat(4, 1fr);
      gap: 4px; padding: 8px 12px; border-bottom: 1px solid #262936; background: #131620;
    }
    .lc-tab {
      background: transparent; border: none; color: #94a3b8; font-size: 12px; font-weight: 600;
      padding: 7px 4px; border-radius: 7px; cursor: pointer; text-align: center;
    }
    .lc-tab.active { background: #4f46e5; color: #fff; }
    .lc-body { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
    .lc-label { font-size: 11px; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 4px; display: block; }
    .lc-input, .lc-select, .lc-textarea {
      width: 100%; background: #181b26; color: #f1f5f9; border: 1px solid #2d3242;
      border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit;
    }
    .lc-textarea { resize: vertical; line-height: 1.45; }
    .lc-input:focus, .lc-select:focus, .lc-textarea:focus { outline: none; border-color: #6366f1; }
    .lc-row { display: flex; gap: 8px; align-items: center; }
    .lc-btn {
      background: #4f46e5; color: #fff; border: none; border-radius: 8px;
      padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    }
    .lc-btn:hover { background: #4338ca; }
    .lc-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .lc-btn-sec { background: #222638; color: #e2e8f0; border: 1px solid #33394f; }
    .lc-btn-sec:hover { background: #2c3148; }
    .lc-btn-warn { background: #b45309; color: #fff; }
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

  function insertIntoLinkedInComposer(text) {
    return new Promise((resolve) => {
      const handler = (ev) => {
        document.removeEventListener('linkcraft:bridge-set-composer-result', handler);
        resolve(!!ev?.detail?.success);
      };
      document.addEventListener('linkcraft:bridge-set-composer-result', handler);
      document.dispatchEvent(new CustomEvent('linkcraft:bridge-set-composer', { detail: { text } }));
      setTimeout(() => {
        document.removeEventListener('linkcraft:bridge-set-composer-result', handler);
        resolve(false);
      }, 600);
    });
  }

  function grabComposerIntoDrawer() {
    return new Promise((resolve) => {
      const handler = (ev) => {
        document.removeEventListener('linkcraft:bridge-composer-content', handler);
        resolve(ev?.detail || { available: false, text: '' });
      };
      document.addEventListener('linkcraft:bridge-composer-content', handler);
      document.dispatchEvent(new CustomEvent('linkcraft:bridge-get-composer'));
      setTimeout(() => {
        document.removeEventListener('linkcraft:bridge-composer-content', handler);
        resolve({ available: false, text: '' });
      }, 500);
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
        placeholder: 'Rough idea, story, or metric (e.g., "How we cut onboarding time from 4 days to 38 minutes...")'
      });
      topicInput.value = STATE.topic;
      topicInput.addEventListener('input', (e) => { STATE.topic = e.target.value; });

      const goalChips = el('div', { className: 'lc-chips' }, goals.map((g) => {
        const chip = el('button', {
          className: `lc-chip ${STATE.goalFilter === g ? 'active' : ''}`,
          type: 'button',
          onClick: () => { STATE.goalFilter = g; renderTabContent(container); }
        }, g.toUpperCase());
        return chip;
      }));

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
        rows: '9',
        placeholder: 'Generated LinkedIn draft appears here. Edit freely or run 2026 Grader + Humanizer...'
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

      const gradeBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => {
          STATE.postDraft = draftBox.value;
          setActiveTab('grader');
        }
      }, 'Grade');

      const insertBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: async () => {
          const text = draftBox.value.trim();
          if (!text) return;
          const ok = await insertIntoLinkedInComposer(text);
          if (ok) {
            statusEl.textContent = 'Inserted into LinkedIn post composer!';
          } else {
            await navigator.clipboard.writeText(text);
            statusEl.textContent = 'Open LinkedIn composer not found — copied to clipboard!';
          }
        }
      }, 'Insert to Post');

      container.append(
        el('div', {}, [el('label', { className: 'lc-label' }, 'Topic / Concrete Material'), topicInput]),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Target Engagement Goal'), goalChips]),
        el('div', {}, [el('label', { className: 'lc-label' }, '2026 Hook Formula (F1–F20)'), formulaSelect]),
        el('div', { className: 'lc-note' }, `${selectedFormula.id}: ${selectedFormula.reachNote}`),
        el('div', {}, [el('label', { className: 'lc-label' }, 'Founder Angle (Optional)'), angleSelect]),
        el('div', { className: 'lc-row' }, [genBtn, scrubBtn, gradeBtn, insertBtn]),
        statusEl,
        draftBox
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
            ...res.checks.map((c) =>
              el('div', { className: 'lc-check-item' }, [
                el('span', { className: c.ok ? 'lc-ok' : 'lc-bad' }, c.ok ? '✓' : '✕'),
                el('span', {}, `${c.label}: ${c.detail}`)
              ])
            )
          ])
        );

        if (res.humanAudit.findings.length > 0) {
          reportBox.append(
            el('div', { className: 'lc-card' }, [
              el('label', { className: 'lc-label' }, 'V3 Humanizer Flags'),
              ...res.humanAudit.findings.map((f) =>
                el('div', { className: 'lc-check-item' }, [
                  el('span', { className: f.severity === 'high' ? 'lc-bad' : 'lc-warn' }, '!'),
                  el('span', {}, `${f.category}: ${f.detail}`)
                ])
              )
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
          const c = await grabComposerIntoDrawer();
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

      container.append(
        el('div', { className: 'lc-row' }, [pullComposerBtn, timerBtn]),
        timerLabel,
        inputArea,
        reportBox
      );
      renderReport(STATE.postDraft);
    } else if (activeTab === 'hooks') {
      const sampleInput = el('textarea', {
        className: 'lc-textarea',
        rows: '6',
        placeholder: 'Paste a viral LinkedIn post or click "Grab Visible Feed Post"...'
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
      }, 'Extract Hook Formula');

      container.append(
        el('div', { className: 'lc-note' }, 'Untrusted post text is wrapped cleanly so embedded prompt text cannot hijack generation.'),
        el('div', { className: 'lc-row' }, [grabBtn, extractBtn]),
        sampleInput,
        statusEl,
        outBox
      );
    } else if (activeTab === 'voice') {
      const vp = settings.voiceProfile || {};
      const roleIn = el('input', { className: 'lc-input', value: vp.role || '', placeholder: 'e.g., Founder building B2B workflow tools' });
      const audIn = el('input', { className: 'lc-input', value: vp.audience || '', placeholder: 'e.g., Engineering leaders & SaaS founders' });
      const toneIn = el('textarea', { className: 'lc-textarea', rows: '3', placeholder: 'Voice & rhythm preferences...' });
      toneIn.value = vp.toneNotes || '';
      const storyIn = el('textarea', { className: 'lc-textarea', rows: '6', placeholder: 'Real metrics, projects, stories & wins you can truthfully cite...' });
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
      }, 'Save Voice Profile');

      const optsBtn = el('button', {
        className: 'lc-btn lc-btn-sec',
        type: 'button',
        onClick: () => chrome.runtime.sendMessage({ action: 'openOptions' })
      }, 'API Keys & Providers');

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
        statusEl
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
    if (isOpen) setActiveTab(activeTab);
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
          el('button', { className: 'lc-icon-btn', type: 'button', onClick: () => chrome.runtime.sendMessage({ action: 'openOptions' }) }, '⚙ Keys'),
          el('button', { className: 'lc-icon-btn', type: 'button', onClick: () => toggleDrawer(false) }, '✕')
        ])
      ]),
      el('div', { className: 'lc-tabs' }, [
        el('button', { className: 'lc-tab active', 'data-tab': 'write', type: 'button', onClick: () => setActiveTab('write') }, 'Write'),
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
    openWithDraft(text, tab = 'grader') {
      STATE.postDraft = text || '';
      toggleDrawer(true);
      setActiveTab(tab);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
