# LinkCraft — Free BYOK LinkedIn & X AI Assistant

<p align="center">
  <img src="assets/banner.svg" alt="LinkCraft — Free, Unlimited BYOK LinkedIn & X AI Assistant" width="100%" />
</p>

**LinkCraft** is a 100% free, unlimited, privacy-first **Manifest V3 Chrome extension** for **LinkedIn** and **X (Twitter)**. Built cleanly from scratch without accounts, credit walls, or SaaS proxies, it combines inline page composers (`world: "MAIN"` editor bridges + Shadow DOM isolation) with transparent **2026 LinkedIn heuristics**, **V3 AI-Tell Scrubbing**, and **20 proven hook formulas** adapted from `sergebulaev/linkedin-skills` — powered directly by your own **Multi-Provider BYOK keys with automatic failover**.

---

## Why LinkCraft Is Better Than Other Extensions

<p align="center">
  <img src="assets/comparison.svg" alt="LinkCraft vs Typical Paid Extensions" width="100%" />
</p>

| Feature / Dimension | Paid Cloud LinkedIn Extensions (e.g., credit-gated assistants) | **LinkCraft (Free & Open Architecture)** |
| :--- | :--- | :--- |
| **Usage Limits & Pricing** | Daily quotas (e.g., 10 comments/day, 5 drafts) + monthly subscription tiers | **100% Free & Unlimited** — no trials, no credits, no upsell modals |
| **BYOK Privacy** | Often routes your API key through a vendor server or blocks direct provider calls | **Direct Browser-to-LLM Fetch:** Keys stay strictly in `chrome.storage.local` and connect directly to OpenAI, Anthropic, Gemini, Groq, OpenRouter, or local Ollama |
| **Reliability on Rate Limits** | Fails if backend WebSocket or single model throttles | **6-Provider Auto-Failover:** Streams via SSE and automatically fails over across your configured providers |
| **Algorithm Scoring** | Server-side black box requiring login | **Instant Offline 2026 Post Grader (`0–100`):** Live mobile (`140` chars) & desktop (`210` chars) `...see more` fold previews, link penalty detection, and hashtag checks |
| **AI Slop & Voice Control** | Generic tone dropdowns that emit *"leverage"*, *"delve"*, *"It's not X, it's Y"* | **V3 Humanizer Engine + Local Story Bank:** Strips forensic AI tokens, caps em dashes (`~1 per 100 words`), flags cliché density, and anchors drafts to your real metrics |
| **UI Isolation** | Global injected CSS can clash with LinkedIn/X themes | **Shadow DOM (`mode: "open"`)** keeps every drawer, wand popover, and slash menu crisp and conflict-free |
| **Prompt Injection Defense** | Raw page scraping passed into shared prompts | **`<untrusted_social_data>` Delimiter Isolation:** Treats scraped posts/DMs/tweets strictly as data and always stops at Draft → Review → User Insert |

---

## System Architecture & How It Works

```mermaid
flowchart LR
    U["User on LinkedIn or X"] --> POP["Toolbar Popup (popup.html)"]
    POP -->|"Settings / Toggle"| STORE["chrome.storage.local (Keys, Voice Profile, Story Bank)"]
    U -->|"Clicks API Keys & Studio"| OPT["Options Page (options.html)"]
    OPT -->|"Test / Save Providers"| SW["MV3 Service Worker (service-worker.js)"]

    subgraph LI["LinkedIn Page (ISOLATED + MAIN World)"]
      CSL["linkedin-content.js (Comment/DM Wands + Selection Bar)"]
      DRW["linkedin-drawer.js (Shadow DOM: Write, Grader, Hooks, Voice)"]
      LIM["bridges/linkedin-main.js (world: MAIN Quill/ProseMirror/interop-iframe)"]
    end

    subgraph XT["X / Twitter Page (ISOLATED + MAIN World)"]
      CSX["twitter-content.js (/ Slash Command Menu + Thread Scraper)"]
      XTM["bridges/twitter-main.js (world: MAIN React Fiber Draft.js Insert)"]
    end

    ENG["engine/linkedin-skills.js (2026 Grader, V3 Humanizer, F1–F20, Security Boundary)"]

    CSL --> ENG
    DRW --> ENG
    CSX --> ENG
    CSL -->|"chrome.runtime.connect SSE Port"| SW
    DRW -->|"chrome.runtime.connect SSE Port"| SW
    CSX -->|"chrome.runtime.connect SSE Port"| SW

    DRW <-->|"CustomEvents"| LIM
    CSX -->|"CustomEvents"| XTM
    SW <-->|"Direct Streaming HTTPS"| LLM["OpenAI / Claude / Gemini / Groq / OpenRouter / Ollama"]
```

---

## Multi-Provider BYOK Streaming & Failover Pipeline

When you draft a post, comment, DM, hook extraction, or X reply, LinkCraft streams tokens live from your active provider — and falls back cleanly if a key hits quota or rate limits (`429`):

```mermaid
sequenceDiagram
    participant UI as Shadow DOM Drawer / Wand
    participant ENG as linkedin-skills.js
    participant SW as Service Worker (linkcraft-stream)
    participant P1 as Primary Provider (e.g. OpenAI / Gemini)
    participant P2 as Failover Provider (e.g. Groq / Ollama)

    UI->>ENG: Wrap scraped context + apply Voice Profile & Story Bank
    ENG-->>UI: Prompt messages (<untrusted_social_data> bounded)
    UI->>SW: Connect Port & send generate payload
    SW->>P1: Stream POST (SSE)
    P1-->>SW: HTTP 429 Rate Limit / Timeout
    SW->>P2: Auto-failover seamlessly with same messages
    P2-->>SW: Streaming token chunks
    SW-->>UI: Stream chunk events in real time
    UI->>ENG: Auto-run V3 Humanizer + update 2026 Grader Score
```

### Supported AI Providers (Zero Backend)

| Provider | Protocol | Default Model | Notes |
| :--- | :--- | :--- | :--- |
| **OpenAI** | Chat Completions SSE | `gpt-4o-mini` | Fast, reliable post & comment drafting |
| **Anthropic Claude** | Messages SSE (`anthropic-dangerous-direct-browser-access`) | `claude-3-5-haiku-latest` | Strong editorial nuance & natural rhythm |
| **Google Gemini** | `streamGenerateContent?alt=sse` | `gemini-2.5-flash` | High speed + generous free developer tier |
| **Groq** | OpenAI-Compatible SSE | `llama-3.3-70b-versatile` | Sub-second reply streaming |
| **OpenRouter** | OpenAI-Compatible SSE | `openai/gpt-4o-mini` | Single key for free `:free` & frontier models |
| **Custom / Ollama** | OpenAI-Compatible SSE | `llama3.2` (`localhost:11434/v1`) | **100% offline** local LLM execution |

---

## 2026 Post Grader & V3 Humanizer Pipeline

```mermaid
flowchart TD
    DRAFT["Post or Comment Draft"] --> HUMAN["V3 Humanizer Scrubber"]
    HUMAN --> F["Strip Forensic AI Leaks (oaicite, turn0search0, cutoff text)"]
    HUMAN --> E["Cap Em Dashes (~1 per 100 words -> comma/colon, never period)"]
    HUMAN --> V["Flag 2026 AI Vocab Clusters & Negative Parallelism"]

    DRAFT --> GRADE["2026 Algorithm Post Grader (Offline)"]
    GRADE --> H1["Line 1 Check: <=140c Mobile / <=210c Desktop Fold"]
    GRADE --> H2["Opener Rule: Number (+34% signal) vs Question (-34% penalty)"]
    GRADE --> H3["Length Window: 900–1,300 Chars Sweet Spot"]
    GRADE --> H4["Link & Tag Penalty: 0 Body Links, 0–3 Hashtags Max"]
    GRADE --> SCORE["Score 0–100 (A–D) + 60m Momentum Window Timer"]
```

### Key Features End-to-End
1. **LinkedIn Login / Connect & Official Optional OAuth (`v1.1.0`):**
   - **Browser Session Connect:** Click **Connect / Login LinkedIn** in the Popup, Drawer, or Options to sign in and auto-sync your LinkedIn Name, Headline, Avatar, and Profile URL safely via DOM detection (zero password or cookie harvesting).
   - **Optional Official LinkedIn OAuth 2.0:** Add your own LinkedIn Developer App Client ID/Secret (`w_member_social`) in Options to publish posts directly via `api.linkedin.com/rest/posts`.
2. **Feed Post Analyzer & One-Click Commenter (`✦ Analyze & Comment`):** Every feed post gets an inline action bar — analyze any post's core thesis, hook effectiveness, and missing gaps + existing comments, draft a 2026-rule comment, auto-open the comment box, insert, and post.
3. **LinkedIn Comment & Threaded Reply Wands (`✦ Craft` / `✦ Reply`):** Automatically distinguishes root comments vs nested replies (`@Commenter`), pulls the parent comment text, and builds threaded replies that spark sub-thread momentum.
4. **LinkedIn Article & Newsletter Studio (`/article/new/`):** Dedicated **Article** tab in the Studio Drawer generates **5 SEO Headlines**, structured **Outlines**, and **Full Long-Form Articles**, inserting directly into LinkedIn's Article Headline & Body editors.
5. **LinkedIn DM & Sales Inbox Assistant:** Reads up to 10 visible conversation turns, drafts concise peer-level responses, and lets you insert or send cleanly.
6. **LinkedIn Post Studio Drawer (`✦ LinkCraft`):** Pick Engagement Goal (**Comments**, **Saves**, **Reposts**, **Likes**), **20 Hook Formulas (`F1–F20`)**, and **10 Founder Angles (`A1–A10`)**; score live with the offline **2026 Post Grader** + **60m Momentum Window** timer; and **Insert to Post** or **Publish Post**.
7. **Inline Text Selection Bar & X `/` Slash Menu:** Highlight `>=12` chars in any LinkedIn editor for 1-click **Humanize / Fix Hook / Tighten / Casual**, or type `/` in X (`[data-testid="tweetTextarea_0"]`) for instant tweet replies.

---

## Project Structure

```text
LinkCraft/
├── manifest.json                 # MV3 manifest (root-loadable, zero build step)
├── assets/
│   ├── banner.svg                # Hero architecture banner
│   └── comparison.svg            # LinkCraft vs paid SaaS comparison graphic
├── icons/                        # Extension icons (16, 32, 48, 128 PNG)
├── shared/
│   └── storage.js                # Typed chrome.storage.local wrapper, defaults & stats
├── engine/
│   └── linkedin-skills.js        # 2026 Post Grader, V3 Humanizer, F1–F20, A1–A10, URN parser
├── background/
│   └── service-worker.js         # 6-provider BYOK SSE streaming & auto-failover router
├── content/
│   ├── linkedin-drawer.js        # Shadow DOM Growth Studio Drawer (Write, Grader, Hooks, Voice)
│   ├── linkedin-content.js       # LinkedIn observers, comment/DM wands, selection toolbar
│   └── twitter-content.js        # X / Twitter "/" slash-command reply assistant
├── bridges/
│   ├── linkedin-main.js          # world: "MAIN" Quill/ProseMirror/interop-iframe editor bridge
│   └── twitter-main.js           # world: "MAIN" Draft.js React Fiber insertion bridge
├── popup/
│   ├── popup.html / .css / .js   # Toolbar popup toggles, provider switch & daily counters
├── options/
│   ├── options.html / .css / .js # Full BYOK Key Manager (w/ Test button), Voice Studio & History
└── tests/
    └── verify.mjs                # Automated verification suite (Node assert)
```

---

## Installation & Testing

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select **`D:\Karan\LinkCraft`**.
3. Open the **LinkCraft** popup → **API Keys & Voice Studio** to add your BYOK API key (or configure local Ollama at `http://localhost:11434/v1`).
4. Run verification tests locally:
   ```bash
   node tests/verify.mjs
   ```

## Suggested GitHub Repository Description
> Free, unlimited BYOK Chrome MV3 extension for LinkedIn & X — offline 2026 algorithm Post Grader, V3 AI-Tell Humanizer, 20 Hook Formulas (F1–F20), inline comment/DM wands, X slash menu, and 6-provider AI auto-failover.
