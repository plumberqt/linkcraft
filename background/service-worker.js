importScripts('../shared/storage.js');

const { getSettings, saveSettings, bumpStat, saveDraftToHistory, logActivity } = globalThis.LinkCraftStorage;

const PORT_NAME = 'linkcraft-stream';
let pendingLoginTabId = null;

function buildCandidateProviders(settings, requestedProvider) {
  const providers = settings.providers || {};
  const primary = requestedProvider || settings.activeProvider || 'openai';
  const ordered = [primary];
  if (settings.autoFailover !== false) {
    for (const id of settings.failoverOrder || []) {
      if (!ordered.includes(id)) ordered.push(id);
    }
  }
  return ordered
    .map((id) => providers[id])
    .filter((p) => p && p.enabled !== false && (p.id === 'custom' || (p.apiKey && p.apiKey.trim().length > 0)));
}

async function parseSSEStream(response, extractChunk, onChunk) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let lineEnd;
    while ((lineEnd = buffer.indexOf('\n')) !== -1) {
      const rawLine = buffer.slice(0, lineEnd).trim();
      buffer = buffer.slice(lineEnd + 1);
      if (!rawLine || rawLine.startsWith(':')) continue;
      if (!rawLine.startsWith('data:')) continue;
      const dataStr = rawLine.slice(5).trim();
      if (dataStr === '[DONE]') return fullText;
      try {
        const parsed = JSON.parse(dataStr);
        const text = extractChunk(parsed);
        if (text) {
          fullText += text;
          onChunk(text, fullText);
        }
      } catch {
        // Ignore partial non-JSON event frames
      }
    }
  }
  return fullText;
}

async function callOpenAICompatible(provider, messages, options, onChunk, signal) {
  const baseUrl = (provider.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json'
  };
  if (provider.apiKey && provider.apiKey.trim()) {
    headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
  }
  if (provider.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://linkcraft.local';
    headers['X-Title'] = 'LinkCraft Extension';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: options.model || provider.model,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 900,
      stream: true
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${provider.name} HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  return parseSSEStream(
    res,
    (json) => json?.choices?.[0]?.delta?.content || '',
    onChunk
  );
}

async function callAnthropic(provider, messages, options, onChunk, signal) {
  const baseUrl = (provider.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  const systemMsgs = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const chatMsgs = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

  const res = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': provider.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    signal,
    body: JSON.stringify({
      model: options.model || provider.model || 'claude-3-5-haiku-latest',
      system: systemMsgs || undefined,
      messages: chatMsgs,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 900,
      stream: true
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${provider.name} HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  return parseSSEStream(
    res,
    (json) => (json?.type === 'content_block_delta' ? json?.delta?.text || '' : ''),
    onChunk
  );
}

async function callGemini(provider, messages, options, onChunk, signal) {
  const baseUrl = (provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const model = encodeURIComponent(options.model || provider.model || 'gemini-2.5-flash');
  const key = encodeURIComponent(provider.apiKey.trim());
  const systemMsgs = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

  const payload = {
    contents,
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens ?? 900
    }
  };
  if (systemMsgs) {
    payload.systemInstruction = { parts: [{ text: systemMsgs }] };
  }

  const res = await fetch(`${baseUrl}/models/${model}:streamGenerateContent?alt=sse&key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${provider.name} HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  return parseSSEStream(
    res,
    (json) => (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''),
    onChunk
  );
}

async function streamWithProvider(provider, messages, options, onChunk, signal) {
  if (provider.id === 'anthropic') {
    return callAnthropic(provider, messages, options, onChunk, signal);
  }
  if (provider.id === 'gemini') {
    return callGemini(provider, messages, options, onChunk, signal);
  }
  return callOpenAICompatible(provider, messages, options, onChunk, signal);
}

async function runGeneration(payload, onEvent, signal) {
  const settings = await getSettings();
  const candidates = buildCandidateProviders(settings, payload.providerId);

  if (candidates.length === 0) {
    throw new Error('NO_API_KEY: Add an API key in LinkCraft Settings (or enable local Ollama) to generate.');
  }

  const errors = [];
  for (const provider of candidates) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      onEvent({ type: 'status', provider: provider.name, model: payload.model || provider.model });
      const text = await streamWithProvider(
        provider,
        payload.messages,
        payload.options || {},
        (chunk, full) => onEvent({ type: 'chunk', chunk, text: full, provider: provider.name }),
        signal
      );
      if (payload.statField) {
        await bumpStat(payload.statField);
      }
      return { text, provider: provider.id, model: payload.options?.model || provider.model };
    } catch (err) {
      if (err.name === 'AbortError' || signal.aborted) throw err;
      errors.push(`${provider.name}: ${err.message}`);
    }
  }

  throw new Error(`All providers failed:\n${errors.join('\n')}`);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME) return;
  let controller = null;
  let disconnected = false;

  const safePost = (msg) => {
    if (disconnected) return;
    try {
      port.postMessage(msg);
    } catch {
      disconnected = true;
    }
  };

  port.onDisconnect.addListener(() => {
    disconnected = true;
    if (controller) controller.abort();
  });

  port.onMessage.addListener(async (msg) => {
    if (msg.type === 'cancel') {
      if (controller) controller.abort();
      return;
    }
    if (msg.type !== 'generate') return;

    if (controller) controller.abort();
    controller = new AbortController();

    try {
      const result = await runGeneration(
        msg.payload,
        (ev) => safePost(ev),
        controller.signal
      );
      safePost({ type: 'done', ...result });
    } catch (err) {
      if (err.name === 'AbortError') {
        safePost({ type: 'cancelled' });
      } else {
        safePost({ type: 'error', error: err.message || String(err) });
      }
    }
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tabId !== pendingLoginTabId || changeInfo.status !== 'complete') return;
  const url = tab?.url || '';
  if (/linkedin\.com\/(feed|in|mynetwork|messaging)/i.test(url)) {
    pendingLoginTabId = null;
    chrome.tabs.sendMessage(tabId, { action: 'syncLinkedInSession' }).catch(() => {});
  }
});

async function startLinkedInOAuthFlow(oauthCfg) {
  const clientId = (oauthCfg?.clientId || '').trim();
  const clientSecret = (oauthCfg?.clientSecret || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Enter both LinkedIn App Client ID and Client Secret first.');
  }
  const redirectUri = chrome.identity.getRedirectURL('linkedin');
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const scope = encodeURIComponent('openid profile email w_member_social');
  const authUrl = `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}&scope=${scope}`;

  const callbackUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true
  });

  const parsed = new URL(callbackUrl);
  const returnedState = parsed.searchParams.get('state');
  const code = parsed.searchParams.get('code');
  const err = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
  if (err) throw new Error(err);
  if (!code || returnedState !== state) throw new Error('OAuth state mismatch or missing authorization code.');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri
  });

  const tokRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const tokJson = await tokRes.json();
  if (!tokRes.ok || !tokJson.access_token) {
    throw new Error(tokJson.error_description || tokJson.error || `Token HTTP ${tokRes.status}`);
  }

  let userinfo = {};
  try {
    const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokJson.access_token}` }
    });
    if (meRes.ok) userinfo = await meRes.json();
  } catch {
    // ignore optional userinfo failure
  }

  const personUrn = userinfo.sub ? `urn:li:person:${userinfo.sub}` : '';
  const next = await saveSettings({
    linkedinAuth: {
      sessionStatus: 'oauth_connected',
      lastSyncedAt: new Date().toISOString(),
      member: {
        name: userinfo.name || '',
        avatarUrl: userinfo.picture || '',
        sub: userinfo.sub || ''
      },
      oauth: {
        clientId,
        clientSecret,
        accessToken: tokJson.access_token,
        expiresAt: Date.now() + ((tokJson.expires_in || 5184000) * 1000),
        personUrn
      }
    }
  });
  await logActivity({ kind: 'linkedin_oauth', summary: `Connected OAuth (${userinfo.name || 'LinkedIn Member'})` });
  return next.linkedinAuth;
}

async function publishLinkedInViaOAuth(text, visibility = 'PUBLIC') {
  const settings = await getSettings();
  const oauth = settings.linkedinAuth?.oauth || {};
  if (!oauth.accessToken || Date.now() > (oauth.expiresAt || 0) || !oauth.personUrn) {
    throw new Error('LinkedIn OAuth token is not connected or expired. Connect OAuth in Options or post via Browser Composer.');
  }
  const payload = {
    author: oauth.personUrn,
    commentary: text,
    visibility,
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: []
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false
  };
  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${oauth.accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': '202405'
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LinkedIn API HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  await bumpStat('postsPublished');
  await logActivity({ kind: 'post_published_api', summary: text.slice(0, 90) });
  return { postId: res.headers.get('x-restli-id') || 'published' };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    switch (msg?.action) {
      case 'getSettings': {
        sendResponse({ ok: true, settings: await getSettings() });
        break;
      }
      case 'saveSettings': {
        sendResponse({ ok: true, settings: await saveSettings(msg.patch || {}) });
        break;
      }
      case 'bumpStat': {
        sendResponse({ ok: true, stats: await bumpStat(msg.field) });
        break;
      }
      case 'saveDraftToHistory': {
        const next = await saveDraftToHistory(msg.entry || {});
        sendResponse({ ok: true, draftHistory: next.draftHistory });
        break;
      }
      case 'logActivity': {
        const next = await logActivity(msg.entry || {});
        sendResponse({ ok: true, activityLog: next.activityLog });
        break;
      }
      case 'openOptions': {
        await chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        break;
      }
      case 'openLinkedInLogin': {
        const tabs = await chrome.tabs.query({ url: ['https://www.linkedin.com/*', 'https://linkedin.com/*'] });
        const existing = tabs.find((t) => !/\/login|\/uas\//.test(t.url || ''));
        if (existing?.id) {
          await chrome.tabs.update(existing.id, { active: true });
          if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true });
          const syncRes = await chrome.tabs.sendMessage(existing.id, { action: 'syncLinkedInSession' }).catch(() => null);
          if (syncRes?.connected) {
            sendResponse({ ok: true, status: 'already_connected', member: syncRes.member });
            break;
          }
        }
        const tab = await chrome.tabs.create({ url: 'https://www.linkedin.com/login', active: true });
        pendingLoginTabId = tab.id;
        sendResponse({ ok: true, status: 'opened_login', tabId: tab.id });
        break;
      }
      case 'syncLinkedInTabSession': {
        const tabs = await chrome.tabs.query({ url: ['https://www.linkedin.com/*', 'https://linkedin.com/*'] });
        const target = tabs.find((t) => !/\/login|\/uas\//.test(t.url || '')) || tabs[0];
        if (!target?.id) {
          sendResponse({ ok: false, error: 'No open LinkedIn tab found.' });
          break;
        }
        const res = await chrome.tabs.sendMessage(target.id, { action: 'syncLinkedInSession' }).catch(() => null);
        sendResponse(res || { ok: false, error: 'Open LinkedIn tab not ready yet — refresh tab.' });
        break;
      }
      case 'connectLinkedInOAuth': {
        try {
          const auth = await startLinkedInOAuthFlow(msg.oauth);
          sendResponse({ ok: true, linkedinAuth: auth });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
        break;
      }
      case 'disconnectLinkedIn': {
        const next = await saveSettings({
          linkedinAuth: {
            sessionStatus: 'disconnected',
            member: { name: '', headline: '', profileUrl: '', avatarUrl: '', sub: '' },
            oauth: { accessToken: '', expiresAt: 0, personUrn: '' }
          }
        });
        sendResponse({ ok: true, linkedinAuth: next.linkedinAuth });
        break;
      }
      case 'publishLinkedInOAuth': {
        try {
          const res = await publishLinkedInViaOAuth(msg.text, msg.visibility);
          sendResponse({ ok: true, ...res });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
        break;
      }
      case 'openLinkedInSurface': {
        const targetUrl = msg.url || 'https://www.linkedin.com/feed/';
        if (msg.pendingAction) {
          await chrome.storage.local.set({ linkcraftPendingAction: msg.pendingAction });
        }
        await chrome.tabs.create({ url: targetUrl, active: true });
        sendResponse({ ok: true });
        break;
      }
      case 'testProvider': {
        const settings = await getSettings();
        const provider = msg.providerOverride || settings.providers?.[msg.providerId];
        if (!provider) {
          sendResponse({ ok: false, error: 'Unknown provider' });
          break;
        }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        try {
          const text = await streamWithProvider(
            provider,
            [{ role: 'user', content: 'Reply with only the single word: OK' }],
            { maxTokens: 16, temperature: 0 },
            () => {},
            ctrl.signal
          );
          clearTimeout(timer);
          sendResponse({ ok: true, reply: text.trim() || 'OK' });
        } catch (err) {
          clearTimeout(timer);
          sendResponse({ ok: false, error: err.message });
        }
        break;
      }
      default:
        sendResponse({ ok: false, error: 'Unknown action' });
    }
  })();
  return true;
});
