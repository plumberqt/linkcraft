(async function () {
  'use strict';

  const { getSettings, saveSettings } = globalThis.LinkCraftStorage;

  const toastEl = document.getElementById('save-toast');
  const autoFailoverEl = document.getElementById('auto-failover');
  const providersListEl = document.getElementById('providers-list');
  const historyListEl = document.getElementById('history-list');
  const liStatusPill = document.getElementById('li-status-pill');
  const liProfileSummary = document.getElementById('li-profile-summary');
  const oauthClientId = document.getElementById('oauth-client-id');
  const oauthClientSecret = document.getElementById('oauth-client-secret');
  const oauthRedirectEl = document.getElementById('oauth-redirect-uri');

  if (oauthRedirectEl && chrome.identity?.getRedirectURL) {
    oauthRedirectEl.textContent = `Redirect URL: ${chrome.identity.getRedirectURL('linkedin')}`;
  }

  function renderLinkedInAuth(settings) {
    const auth = settings.linkedinAuth || {};
    const status = auth.sessionStatus || 'disconnected';
    const connected = status !== 'disconnected';
    liStatusPill.textContent = status === 'oauth_connected' ? 'OAuth + Session Connected' : (connected ? 'Browser Session Connected' : 'Disconnected');
    liStatusPill.style.color = connected ? '#34d399' : '#fbbf24';
    liProfileSummary.textContent = connected
      ? `Signed in as ${auth.member?.name || 'LinkedIn Member'}${auth.member?.headline ? ` — ${auth.member.headline}` : ''}${auth.member?.profileUrl ? ` (${auth.member.profileUrl})` : ''}`
      : 'Click "Connect / Login LinkedIn" to sign into LinkedIn and sync your account.';
    oauthClientId.value = auth.oauth?.clientId || '';
    oauthClientSecret.value = auth.oauth?.clientSecret || '';
  }

  function showToast(msg = 'Saved') {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function renderProviders(settings) {
    providersListEl.innerHTML = '';
    for (const p of Object.values(settings.providers || {})) {
      const card = document.createElement('div');
      card.className = `prov-card ${settings.activeProvider === p.id ? 'active' : ''}`;

      const top = document.createElement('div');
      top.className = 'prov-top';

      const radioWrap = document.createElement('label');
      radioWrap.className = 'inline-chk';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'active-provider';
      radio.checked = settings.activeProvider === p.id;
      radio.addEventListener('change', async () => {
        const next = await saveSettings({ activeProvider: p.id });
        renderProviders(next);
        showToast(`${p.name} set active`);
      });
      const title = document.createElement('strong');
      title.textContent = p.name;
      radioWrap.append(radio, title);

      const rightBtns = document.createElement('div');
      rightBtns.style.cssText = 'display:flex;gap:6px;align-items:center;';
      const testStatus = document.createElement('span');
      testStatus.className = 'test-msg';

      const testBtn = document.createElement('button');
      testBtn.className = 'btn sec';
      testBtn.type = 'button';
      testBtn.textContent = 'Test';

      const saveBtn = document.createElement('button');
      saveBtn.className = 'btn primary';
      saveBtn.type = 'button';
      saveBtn.textContent = 'Save';

      rightBtns.append(testStatus, testBtn, saveBtn);
      top.append(radioWrap, rightBtns);

      const fields = document.createElement('div');
      fields.className = 'prov-fields';

      const keyLabel = document.createElement('label');
      keyLabel.innerHTML = '<span>API Key</span>';
      const keyIn = document.createElement('input');
      keyIn.type = 'password';
      keyIn.value = p.apiKey || '';
      keyIn.placeholder = p.id === 'custom' ? 'Optional for local Ollama' : 'Paste API key...';
      keyLabel.appendChild(keyIn);

      const modelLabel = document.createElement('label');
      modelLabel.innerHTML = '<span>Model</span>';
      const modelIn = document.createElement('input');
      modelIn.type = 'text';
      modelIn.value = p.model || '';
      modelLabel.appendChild(modelIn);

      const urlLabel = document.createElement('label');
      urlLabel.className = 'full-w';
      urlLabel.innerHTML = '<span>Base URL</span>';
      const urlIn = document.createElement('input');
      urlIn.type = 'text';
      urlIn.value = p.baseUrl || '';
      urlLabel.appendChild(urlIn);

      fields.append(keyLabel, modelLabel, urlLabel);

      saveBtn.addEventListener('click', async () => {
        const next = await saveSettings({
          providers: {
            [p.id]: {
              apiKey: keyIn.value.trim(),
              model: modelIn.value.trim(),
              baseUrl: urlIn.value.trim(),
              enabled: true
            }
          }
        });
        showToast(`${p.name} saved`);
        renderProviders(next);
      });

      testBtn.addEventListener('click', () => {
        testStatus.textContent = 'Testing...';
        chrome.runtime.sendMessage({
          action: 'testProvider',
          providerId: p.id,
          providerOverride: {
            ...p,
            apiKey: keyIn.value.trim(),
            model: modelIn.value.trim(),
            baseUrl: urlIn.value.trim(),
            enabled: true
          }
        }, (res) => {
          testStatus.textContent = res?.ok ? `OK (${res.reply})` : `Error: ${res?.error || 'failed'}`;
          testStatus.style.color = res?.ok ? '#34d399' : '#f87171';
        });
      });

      card.append(top, fields);
      providersListEl.appendChild(card);
    }
  }

  function renderHistory(settings) {
    historyListEl.innerHTML = '';
    const list = settings.draftHistory || [];
    if (list.length === 0) {
      historyListEl.innerHTML = '<p class="hint">No saved drafts yet. Drafts generated in the LinkedIn drawer appear here automatically.</p>';
      return;
    }
    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'hist-item';
      const meta = document.createElement('div');
      meta.className = 'hist-meta';
      meta.innerHTML = `<span>${item.formula || item.type || 'Draft'} · Score ${item.score ?? '-'}/100</span><span>${(item.createdAt || '').slice(0, 10)}</span>`;
      const body = document.createElement('div');
      body.className = 'hist-text';
      body.textContent = item.text || '';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'btn sec';
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(item.text || '');
        showToast('Copied draft');
      });
      card.append(meta, body, copyBtn);
      historyListEl.appendChild(card);
    }
  }

  const s = await getSettings();
  autoFailoverEl.checked = s.autoFailover !== false;
  autoFailoverEl.addEventListener('change', async () => {
    await saveSettings({ autoFailover: autoFailoverEl.checked });
    showToast('Failover updated');
  });

  document.getElementById('v-role').value = s.voiceProfile?.role || '';
  document.getElementById('v-audience').value = s.voiceProfile?.audience || '';
  document.getElementById('v-positioning').value = s.voiceProfile?.positioning || '';
  document.getElementById('v-tone').value = s.voiceProfile?.toneNotes || '';
  document.getElementById('v-story').value = s.voiceProfile?.storyBank || '';
  document.getElementById('v-max-chars').value = s.voiceProfile?.maxCommentChars || 320;
  document.getElementById('v-strict').checked = s.voiceProfile?.strictHumanizer !== false;

  document.getElementById('btn-save-voice').addEventListener('click', async () => {
    await saveSettings({
      voiceProfile: {
        role: document.getElementById('v-role').value.trim(),
        audience: document.getElementById('v-audience').value.trim(),
        positioning: document.getElementById('v-positioning').value.trim(),
        toneNotes: document.getElementById('v-tone').value.trim(),
        storyBank: document.getElementById('v-story').value.trim(),
        maxCommentChars: Number(document.getElementById('v-max-chars').value) || 320,
        strictHumanizer: document.getElementById('v-strict').checked
      }
    });
    showToast('Voice Profile saved');
  });

  document.getElementById('btn-clear-history').addEventListener('click', async () => {
    const next = await saveSettings({ draftHistory: [] });
    renderHistory(next);
    showToast('History cleared');
  });

  document.getElementById('btn-li-login').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openLinkedInLogin' }, async () => {
      renderLinkedInAuth(await getSettings());
      showToast('LinkedIn tab opened');
    });
  });

  document.getElementById('btn-li-sync').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'syncLinkedInTabSession' }, async (res) => {
      renderLinkedInAuth(await getSettings());
      showToast(res?.connected ? 'Synced LinkedIn profile' : (res?.error || 'Log in on LinkedIn tab first'));
    });
  });

  document.getElementById('btn-li-disconnect').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'disconnectLinkedIn' }, async () => {
      renderLinkedInAuth(await getSettings());
      showToast('Disconnected');
    });
  });

  document.getElementById('btn-oauth-connect').addEventListener('click', () => {
    chrome.runtime.sendMessage({
      action: 'connectLinkedInOAuth',
      oauth: {
        clientId: oauthClientId.value.trim(),
        clientSecret: oauthClientSecret.value.trim()
      }
    }, async (res) => {
      renderLinkedInAuth(await getSettings());
      showToast(res?.ok ? 'LinkedIn OAuth Connected' : (res?.error || 'OAuth failed'));
    });
  });

  renderLinkedInAuth(s);
  renderProviders(s);
  renderHistory(s);
})();
