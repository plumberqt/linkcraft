importScripts('../shared/storage.js');

const { getSettings, saveSettings, bumpStat, saveDraftToHistory } = globalThis.LinkCraftStorage;

const PORT_NAME = 'linkcraft-stream';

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
      case 'openOptions': {
        await chrome.runtime.openOptionsPage();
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
