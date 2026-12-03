(async function () {
  'use strict';

  const { getSettings, saveSettings } = globalThis.LinkCraftStorage;

  const toggleEnabled = document.getElementById('toggle-enabled');
  const providerSelect = document.getElementById('provider-select');
  const keyBadge = document.getElementById('key-badge');
  const liBadge = document.getElementById('li-badge');
  const liMemberEl = document.getElementById('li-member-name');

  const fFeed = document.getElementById('f-feed');
  const fComments = document.getElementById('f-comments');
  const fDms = document.getElementById('f-dms');
  const fDrawer = document.getElementById('f-drawer');
  const fSel = document.getElementById('f-sel');
  const fX = document.getElementById('f-x');

  function updateKeyBadge(settings) {
    const p = settings.providers?.[settings.activeProvider];
    const ready = p && (p.id === 'custom' || (p.apiKey && p.apiKey.trim().length > 0));
    keyBadge.textContent = ready ? `${p.model}` : 'No API Key';
    keyBadge.classList.toggle('ok', !!ready);
  }

  function updateLinkedInBadge(settings) {
    const auth = settings.linkedinAuth || {};
    const status = auth.sessionStatus || 'disconnected';
    const connected = status !== 'disconnected';
    liBadge.textContent = status === 'oauth_connected' ? 'OAuth Connected' : (connected ? 'Connected' : 'Disconnected');
    liBadge.classList.toggle('ok', connected);
    liMemberEl.textContent = connected
      ? `${auth.member?.name || 'LinkedIn Member'}${auth.member?.headline ? ` · ${auth.member.headline}` : ''}`
      : 'Click Connect to sign in on LinkedIn';
  }

  async function render() {
    const s = await getSettings();
    toggleEnabled.checked = s.extensionEnabled !== false;
    fFeed.checked = s.features?.linkedinFeedAnalyze !== false;
    fComments.checked = s.features?.linkedinComments !== false;
    fDms.checked = s.features?.linkedinMessages !== false;
    fDrawer.checked = s.features?.linkedinDrawer !== false;
    fSel.checked = s.features?.linkedinSelectionBar !== false;
    fX.checked = s.features?.twitterSlashMenu !== false;

    document.getElementById('stat-posts').textContent = s.stats?.postsDrafted || 0;
    document.getElementById('stat-articles').textContent = s.stats?.articlesDrafted || 0;
    document.getElementById('stat-comments').textContent = (s.stats?.commentsGenerated || 0) + (s.stats?.repliesGenerated || 0);
    document.getElementById('stat-dms').textContent = s.stats?.dmsGenerated || 0;

    providerSelect.innerHTML = '';
    for (const p of Object.values(s.providers || {})) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const hasKey = p.id === 'custom' || (p.apiKey && p.apiKey.trim());
      opt.textContent = `${p.name} (${p.model})${hasKey ? '' : ' — needs key'}`;
      if (p.id === s.activeProvider) opt.selected = true;
      providerSelect.appendChild(opt);
    }
    updateKeyBadge(s);
    updateLinkedInBadge(s);
  }

  toggleEnabled.addEventListener('change', () => saveSettings({ extensionEnabled: toggleEnabled.checked }));
  fFeed.addEventListener('change', () => saveSettings({ features: { linkedinFeedAnalyze: fFeed.checked } }));
  fComments.addEventListener('change', () => saveSettings({ features: { linkedinComments: fComments.checked } }));
  fDms.addEventListener('change', () => saveSettings({ features: { linkedinMessages: fDms.checked } }));
  fDrawer.addEventListener('change', () => saveSettings({ features: { linkedinDrawer: fDrawer.checked } }));
  fSel.addEventListener('change', () => saveSettings({ features: { linkedinSelectionBar: fSel.checked } }));
  fX.addEventListener('change', () => saveSettings({ features: { twitterSlashMenu: fX.checked } }));

  providerSelect.addEventListener('change', async () => {
    const next = await saveSettings({ activeProvider: providerSelect.value });
    updateKeyBadge(next);
  });

  document.getElementById('btn-li-connect').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openLinkedInLogin' }, () => {
      setTimeout(render, 500);
    });
  });

  document.getElementById('btn-li-sync').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'syncLinkedInTabSession' }, () => render());
  });

  const openLinkedInOrDrawer = async (url, tabName) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url?.includes('linkedin.com') && tabName) {
      chrome.tabs.sendMessage(tab.id, { action: 'openDrawerTab', tab: tabName });
      window.close();
      return;
    }
    chrome.runtime.sendMessage({ action: 'openLinkedInSurface', url }, () => window.close());
  };

  document.getElementById('qa-post').addEventListener('click', () => openLinkedInOrDrawer('https://www.linkedin.com/feed/?shareActive=true', 'write'));
  document.getElementById('qa-article').addEventListener('click', () => openLinkedInOrDrawer('https://www.linkedin.com/article/new/', 'article'));
  document.getElementById('qa-feed').addEventListener('click', () => openLinkedInOrDrawer('https://www.linkedin.com/feed/', null));
  document.getElementById('qa-dm').addEventListener('click', () => openLinkedInOrDrawer('https://www.linkedin.com/messaging/', null));

  document.getElementById('btn-open-options').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });

  document.getElementById('btn-open-drawer').addEventListener('click', () => openLinkedInOrDrawer('https://www.linkedin.com/feed/', 'write'));

  await render();
})();
