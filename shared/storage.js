(function (root) {
  'use strict';

  const DEFAULT_PROVIDERS = {
    openai: {
      id: 'openai',
      name: 'OpenAI',
      apiKey: '',
      model: 'gpt-4o-mini',
      baseUrl: 'https://api.openai.com/v1',
      enabled: true
    },
    anthropic: {
      id: 'anthropic',
      name: 'Anthropic Claude',
      apiKey: '',
      model: 'claude-3-5-haiku-latest',
      baseUrl: 'https://api.anthropic.com/v1',
      enabled: true
    },
    gemini: {
      id: 'gemini',
      name: 'Google Gemini',
      apiKey: '',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      enabled: true
    },
    groq: {
      id: 'groq',
      name: 'Groq',
      apiKey: '',
      model: 'llama-3.3-70b-versatile',
      baseUrl: 'https://api.groq.com/openai/v1',
      enabled: true
    },
    openrouter: {
      id: 'openrouter',
      name: 'OpenRouter',
      apiKey: '',
      model: 'openai/gpt-4o-mini',
      baseUrl: 'https://openrouter.ai/api/v1',
      enabled: true
    },
    custom: {
      id: 'custom',
      name: 'Custom / Ollama',
      apiKey: '',
      model: 'llama3.2',
      baseUrl: 'http://localhost:11434/v1',
      enabled: false
    }
  };

  const DEFAULT_COMMENT_PRESETS = [
    {
      id: 'insight',
      label: 'Sharp Insight',
      icon: '💡',
      instruction: 'Add one specific operational insight or data point not already mentioned in the post. End cleanly or with a concrete question.'
    },
    {
      id: 'pushback',
      label: 'Respectful Pushback',
      icon: '🤔',
      instruction: 'Acknowledge the core premise, then introduce a nuanced edge case or trade-off where the opposite happens in practice.'
    },
    {
      id: 'question',
      label: 'Experience Question',
      icon: '❓',
      instruction: 'Share a brief 1-sentence reaction rooted in execution, then ask a hyper-specific follow-up question that sparks a sub-thread.'
    },
    {
      id: 'story',
      label: 'Micro-Story',
      icon: '📌',
      instruction: 'Connect the post to a brief concrete observation from real operator experience with a specific detail or metric.'
    },
    {
      id: 'support',
      label: 'Constructive Build',
      icon: '👍',
      instruction: 'Agree with a non-obvious mechanism in the post and extend it with one practical next step.'
    }
  ];

  const DEFAULT_X_PRESETS = [
    { id: 'x-direct', slug: 'Direct', icon: '🎯', prompt: 'Write a direct, clear, no-nonsense reply under 240 characters that adds one concrete point.' },
    { id: 'x-witty', slug: 'Witty', icon: '😄', prompt: 'Write a clever, grounded reply with dry wit matching X tone. Keep it concise, zero hashtags.' },
    { id: 'x-agree', slug: 'Build On It', icon: '👍', prompt: 'Build on the tweet with one concrete mechanism or real-world example.' },
    { id: 'x-disagree', slug: 'Counterpoint', icon: '🤔', prompt: 'Respectfully challenge one assumption in the tweet with a specific edge case.' },
    { id: 'x-question', slug: 'Sharp Question', icon: '❓', prompt: 'Ask one sharp, non-generic follow-up question the author would actually want to answer.' }
  ];

  const DEFAULT_SETTINGS = {
    extensionEnabled: true,
    features: {
      linkedinComments: true,
      linkedinMessages: true,
      linkedinDrawer: true,
      linkedinSelectionBar: true,
      linkedinFeedAnalyze: true,
      twitterSlashMenu: true
    },
    linkedinAuth: {
      sessionStatus: 'disconnected', // 'disconnected' | 'browser_session' | 'oauth_connected'
      member: {
        name: '',
        headline: '',
        profileUrl: '',
        avatarUrl: '',
        sub: ''
      },
      lastSyncedAt: '',
      oauth: {
        clientId: '',
        clientSecret: '',
        accessToken: '',
        expiresAt: 0,
        personUrn: ''
      }
    },
    activeProvider: 'openai',
    failoverOrder: ['openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'custom'],
    autoFailover: true,
    providers: DEFAULT_PROVIDERS,
    voiceProfile: {
      role: '',
      audience: '',
      positioning: '',
      productDescription: '',
      toneNotes: 'Direct, human, specific numbers over adjectives. No corporate fluff.',
      storyBank: '',
      isFounder: false,
      strictHumanizer: true,
      maxCommentChars: 320
    },
    commentPresets: DEFAULT_COMMENT_PRESETS,
    twitterPresets: DEFAULT_X_PRESETS,
    stats: {
      date: new Date().toISOString().slice(0, 10),
      commentsGenerated: 0,
      repliesGenerated: 0,
      postsDrafted: 0,
      postsPublished: 0,
      articlesDrafted: 0,
      postsAnalyzed: 0,
      xRepliesGenerated: 0,
      dmsGenerated: 0
    },
    draftHistory: [],
    activityLog: []
  };

  function deepMerge(target, source) {
    const out = Array.isArray(target) ? [...target] : { ...target };
    if (!source || typeof source !== 'object') return out;
    for (const key of Object.keys(source)) {
      const sv = source[key];
      const tv = out[key];
      if (sv && typeof sv === 'object' && !Array.isArray(sv) && tv && typeof tv === 'object' && !Array.isArray(tv)) {
        out[key] = deepMerge(tv, sv);
      } else if (sv !== undefined) {
        out[key] = sv;
      }
    }
    return out;
  }

  async function getSettings() {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) {
      return deepMerge(DEFAULT_SETTINGS, {});
    }
    const res = await chrome.storage.local.get(['linkcraftSettings']);
    const merged = deepMerge(DEFAULT_SETTINGS, res.linkcraftSettings || {});
    const today = new Date().toISOString().slice(0, 10);
    if (merged.stats.date !== today) {
      merged.stats = {
        date: today,
        commentsGenerated: 0,
        repliesGenerated: 0,
        postsDrafted: 0,
        postsPublished: 0,
        articlesDrafted: 0,
        postsAnalyzed: 0,
        xRepliesGenerated: 0,
        dmsGenerated: 0
      };
    }
    return merged;
  }

  async function saveSettings(patch) {
    const current = await getSettings();
    const next = deepMerge(current, patch);
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ linkcraftSettings: next });
    }
    return next;
  }

  async function bumpStat(field) {
    const current = await getSettings();
    const today = new Date().toISOString().slice(0, 10);
    if (current.stats.date !== today) {
      current.stats = {
        date: today,
        commentsGenerated: 0,
        repliesGenerated: 0,
        postsDrafted: 0,
        postsPublished: 0,
        articlesDrafted: 0,
        postsAnalyzed: 0,
        xRepliesGenerated: 0,
        dmsGenerated: 0
      };
    }
    current.stats[field] = (current.stats[field] || 0) + 1;
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ linkcraftSettings: current });
    }
    return current.stats;
  }

  async function saveDraftToHistory(entry) {
    const current = await getSettings();
    const item = {
      id: `lc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      ...entry
    };
    const nextHistory = [item, ...(current.draftHistory || [])].slice(0, 40);
    return saveSettings({ draftHistory: nextHistory });
  }

  async function logActivity(entry) {
    const current = await getSettings();
    const item = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      ...entry
    };
    const nextLog = [item, ...(current.activityLog || [])].slice(0, 50);
    return saveSettings({ activityLog: nextLog });
  }

  const api = {
    DEFAULT_PROVIDERS,
    DEFAULT_COMMENT_PRESETS,
    DEFAULT_X_PRESETS,
    DEFAULT_SETTINGS,
    deepMerge,
    getSettings,
    saveSettings,
    bumpStat,
    saveDraftToHistory,
    logActivity
  };

  root.LinkCraftStorage = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
