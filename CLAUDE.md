# CLAUDE.md — Gantt Chart + Chat AI (Cloudflare Pages)

## Goal

Build a single-page `index.html` to deploy on **Cloudflare Pages** that combines:
1. A **Gantt chart** (Frappe Gantt) that loads project data from an n8n endpoint.
2. A **custom AI chat** that calls an n8n webhook and highlights deliverables on the Gantt.

---

## File structure

```
/
├── index.html                    ← HTML only, no inline logic
├── tests/unit/                   ← Vitest unit tests (`npm test`)
├── assets/
│   ├── css/
│   │   ├── style.css             ← reset, CSS variables, header, layout, global scrollbar
│   │   ├── gantt.css             ← Gantt section, left panel, Frappe overrides, scroll
│   │   └── chat.css              ← chat section, messages, input area
│   └── js/
│       ├── config.js             ← API_KEY and endpoints (gitignored — use config.example.js as template)
│       ├── config.example.js     ← public template for config.js
│       ├── utils.js              ← escapeHtml(): required for any untrusted value used in innerHTML or passed to Frappe
│       ├── app.js                ← shared state, config, mock data
│       ├── gantt.js              ← all Gantt logic (load, scroll, highlight, view controls)
│       └── chat.js               ← all chat logic (messages, send, status)
```

`index.html` contains only markup and `<script>` tags (Frappe Gantt CDN + `config.js` + `utils.js` + `app.js` + `gantt.js` + `chat.js`).  
CSS is split into three files loaded in order: `style.css` → `gantt.css` → `chat.css` (variables must load first).  
JS is split into three files: `app.js` (shared state) → `gantt.js` (Gantt logic) → `chat.js` (chat logic).

---

## Backend endpoints (n8n)

| Purpose | Method | URL | Workflow |
| --- | --- | --- | --- |
| Load Gantt data | GET | `https://n8n.example.com/webhook/gantt-data` | Gantt Data Endpoint (ID: `<GANTT_WORKFLOW_ID>`) |
| Send chat message | POST | `https://n8n.example.com/webhook/ai-chat` | AI Chat Endpoint (ID: `<CHAT_WORKFLOW_ID>`) |

Every request must include the header:
```
X-API-Key: <secret-token>
```

The token is a placeholder in the code; the user will replace it. Do not hardcode a real token.

**Troubleshooting n8n connectivity:**

- If a webhook returns HTTP 200 with an empty body, check the n8n workflow's Google Sheets credentials. OAuth2 refresh tokens can expire even though the credential appears "connected" in the n8n UI. Delete and recreate the credential, then reassign it to the affected node and save the workflow.
- Test the endpoint in a browser or curl before debugging the frontend.

---

## Data shapes

### GET /gantt-data — response
```json
[
  { "deliverable": "Phase 1", "start": "2025-01-01", "end": "2025-02-15" },
  { "deliverable": "Phase 2", "start": "2025-02-01", "end": "2025-03-30" }
]
```

**Note on date formats:** n8n may return dates in `M/D/YY` format (from Google Sheets) or other formats. The frontend normalizes these to `YYYY-MM-DD` in `gantt.js` via the `normalizeDate()` function before passing to Frappe Gantt, which requires `YYYY-MM-DD` format. The function handles `M/D/YY`, `M/D/YYYY`, and `YYYY-MM-DD` formats transparently.

### POST /ai-chat — request body
```json
{ "message": "user message" }
```

### POST /ai-chat — response
```json
{
  "answer": "Text to show the user",
  "highlights": ["Phase 1", "Phase 2"]
}
```

---

## Google Sheets columns (context only — not used directly by the frontend)

The source Google Sheets document ID: `<SPREADSHEET_ID>`

The AI Chat workflow reads several tabs in parallel (deliverables, planning data, master data and a risk register). The Gantt chart only uses `Deliverable`, `Start` and `End`.

---

## AI Chat workflow — n8n node structure

Workflow: **AI Chat Endpoint** (ID: `<CHAT_WORKFLOW_ID>`)

```
POST /ai-chat
  └── [N Google Sheets nodes in parallel, one per tab]
        └── Chained Merge nodes
              └── Build Prompt Context  (Code node)
                    └── Ask OpenAI
                          └── Parse AI Response
                                └── Respond to Webhook
```

**Why chained Merge nodes:** n8n Merge node v3 in "append" mode only supports 2 inputs at a time, so merging N sources requires N-1 sequential Merge nodes.

**Build Prompt Context** (Code node) merges all rows into a single context string:

```js
const message = $('POST /ai-chat').first().json.body.message;
const context = items
  .filter(item => Object.keys(item.json).length > 0)
  .map(item => {
    const r = item.json;
    return Object.entries(r)
      .filter(([k, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
  })
  .filter(row => row.length > 0)
  .join('\n');
return [{ json: { message, context } }];
```

**Google Sheets credential in use:** ID `<CREDENTIAL_ID>` (OAuth2). If this credential expires, the webhook returns HTTP 200 with an empty body — see troubleshooting note above.

---

## Gantt chart requirements

- Library: **[Frappe Gantt](https://frappe.io/gantt)** — load via CDN.
- Map fields: `deliverable → name/id`, `start → start`, `end → end`.
- Default bar color: neutral (e.g. `#4f86c6`).
- When the chat returns `highlights[]`: change the color of matching bars to a highlight color (e.g. `#f6a623`). Non-highlighted bars return to default.
- Matching is case-insensitive on the `deliverable` name.

---

## Chat UI requirements

- Fixed panel (sidebar or bottom drawer — choose the cleanest layout).
- Elements: message history area, text input, send button.
- On send:
  1. Show the user message immediately.
  2. Show a loading indicator while waiting.
  3. On response: display `data.answer` and apply `data.highlights` to the Gantt.
  4. On error: show a friendly inline error message.
- Support sending with `Enter` key (Shift+Enter for newline if multiline input is used).

---

## Security notes

- The `X-API-Key` token will be visible in frontend JS. This is acceptable because Cloudflare Access ensures only authenticated users can load the page.
- Credentials live in `assets/js/config.js` (gitignored). Never commit that file.
- Use `assets/js/config.example.js` as the public template — it contains only placeholder values.
- Do not add any server-side logic to `index.html`; it is a static file.

---

## JS structure

### app.js

| Section | Contents |
| --- | --- |
| `Config` | `TEST_MODE` (demo mode when `config.js` is missing), `authHeaders` (reads `API_KEY`, `GANTT_ENDPOINT`, `CHAT_ENDPOINT` from `config.js`) |
| `Test data` | `MOCK_GANTT`, `MOCK_CHAT_RESPONSES` |
| `State` | `ganttInstance`, `tasks` |

### gantt.js

| Function | Purpose |
| --- | --- |
| `loadGantt()` | Fetch data, build tasks, instantiate `new Gantt()`, call init helpers |
| `buildLeftPanel()` | Render the name/start/end/days sidebar; rows are clickable (calls `scrollToBar`) |
| `scrollToBar(taskId)` | Smooth-scroll the chart horizontally to center a bar by task ID |
| `syncScroll()` | Sync vertical scroll: Frappe's `.gantt-container` → `#gantt-left-panel` |
| `initDragScroll()` | Drag-to-scroll on Frappe's `.gantt-container` |
| `applyHighlights()` | Highlight/dim bars based on chat response |
| `initViewControls()` | Day/Week/Month button listeners |

### chat.js

| Function | Purpose |
| --- | --- |
| `appendMessage()` | Add a message bubble to the chat |
| `setStatus()` | Update the status indicator |
| `sendMessage()` | POST to chat endpoint, apply highlights |
| `initChat()` | Wire up send button and Enter key |

---

## Frappe Gantt — DOM structure (critical)

When `new Gantt('#gantt', tasks, options)` is called, Frappe **wraps the SVG in its own div**:

```text
#gantt-container          ← our div (overflow: hidden, cursor: grab)
  └── div.gantt-container ← created by Frappe (overflow: auto — THIS is the real scroll container)
        └── svg#gantt.gantt
```

**Consequences:**

- `#gantt-container` has `scrollWidth == clientWidth` — setting its `scrollLeft` does nothing.
- All scroll operations (drag, sync) must target `div.gantt-container` via `outer.querySelector('.gantt-container')`.
- `#gantt-left-panel` uses `overflow-y: scroll` with a hidden scrollbar so its `scrollTop` can be set programmatically by `syncScroll()`.

## Frappe Gantt — configuration used

```js
new Gantt('#gantt', tasks, {
  view_mode:   'Week',
  date_format: 'YYYY-MM-DD',
  bar_height:  28,
  padding:     18,
  scroll_to:   'today',   // positions the chart at today's date on load
});
```

---

## Frappe Gantt — known bug: gantt_end calculated from last array task

**Frappe Gantt v0.6.1** sets its internal `gantt_end` (the rightmost date of the rendered grid) from the **last task in the input array**, not from the true maximum end date across all tasks.

**Symptom:** if the last task in the array has an earlier date than other tasks, the grid is clipped — bars for late tasks are positioned beyond the rendered grid and beyond `maxScrollLeft`, making them invisible even though they exist in the DOM.

**Fix applied in `loadGantt()`:** after `new Gantt()`, `gantt_end` is overridden with the true maximum end date and the chart is re-rendered. Tasks are also sorted by `start` date, which keeps the chart and side panel chronological but does not by itself guarantee a correct `gantt_end`.

---

## Unit tests

Run `npm install` and `npm test` (Vitest + jsdom). Tests live in `tests/unit/`.

---

## Left-panel view switch (Gantt ↔ Dashboard)

The left section has two views toggled by tab buttons in the header and by chat commands.

### HTML structure

```text
<section class="gantt-section">
  <div class="section-header">
    <div class="section-tabs">          ← Gantt | Dashboard tab buttons
    <div class="view-controls" id="gantt-view-controls">   ← Day/Week/Month (hidden when Dashboard active)

  <div id="gantt-view">                 ← Gantt loading / error / wrapper
  <div id="dashboard-view">             ← db-empty hint + db-content (KPIs + charts)
```

### Switch triggers

| Action | Result |
| --- | --- |
| Click "Dashboard" tab | `switchView('dashboard')` |
| Click "Gantt" tab | `switchView('gantt')` |
| Chat: `"dashboard screen"` chip / typed | AI call → response auto-switches to Dashboard view |
| Chat: `"gantt"` / `"show gantt"` / `"vista gantt"` | `switchView('gantt')` — no AI call |

### gantt.js functions

| Function | Purpose |
| --- | --- |
| `switchView(name)` | Toggles `#gantt-view` / `#dashboard-view` visibility, updates tab active state, hides Day/Week/Month controls when Dashboard is active |
| `renderDashboardPanel(data)` | Renders full-panel dashboard: 4-column KPI row + 2-column chart grid (180px canvases) into `#db-content` |
| `initViewTabs()` | Wires `.btn-tab` click listeners |

### chat.js integration

When AI returns `data.type === 'dashboard'`, `sendMessage()` calls both:

- `renderDashboard(data, loadingDiv)` — compact inline version in chat
- `switchView('dashboard')` + `renderDashboardPanel(data)` — full-panel version on the left

---

## Quick-action chips

Pill-shaped shortcut buttons displayed above the chat input area (`chat-quick-actions`). Clicking a chip calls `sendMessage(btn.dataset.cmd)` — the textarea is not modified.

```html
<div class="chat-quick-actions">
  <button class="btn-quick" data-cmd="dashboard screen">Dashboard</button>
  <button class="btn-quick" data-cmd="show gantt">Gantt</button>
</div>
```

To add more chips: add another `<button class="btn-quick" data-cmd="...">` in `index.html`. No JS changes needed.

`sendMessage(quickText = null)` — accepts an optional override text so chips bypass the textarea.

---

## Risk dashboard

When the user sends a message containing trigger phrases (examples, in Spanish as configured in the workflow prompt: "dashboard de riesgos", "muestra dashboard", "métricas de riesgo", "resumen de riesgos"), the AI Chat workflow returns a structured JSON response that the frontend renders as an inline dashboard.

### Response format (n8n → frontend)

```json
{
  "type": "dashboard",
  "title": "Risk Dashboard",
  "answer": "Brief 1-2 sentence summary.",
  "highlights": [],
  "data": {
    "kpis": [
      { "label": "Total risks",   "value": 12, "color": "#5b8dee" },
      { "label": "High severity",  "value": 3, "color": "#e05252" },
      { "label": "Medium severity", "value": 5, "color": "#f6a623" },
      { "label": "Low severity",  "value": 4, "color": "#27ae60" }
    ],
    "charts": [
      {
        "id": "by-category",
        "type": "bar",
        "title": "Risks by category",
        "labels": ["Cat1", "Cat2"],
        "values": [N1, N2],
        "color": "#5b8dee"
      },
      {
        "id": "by-severity",
        "type": "doughnut",
        "title": "By severity",
        "labels": ["High", "Medium", "Low"],
        "values": [N1, N2, N3],
        "colors": ["#e05252", "#f6a623", "#27ae60"]
      }
    ]
  }
}
```

For all other questions the AI returns `{ "answer": "...", "highlights": [...] }` as before.

### Frontend rendering (`chat.js`)

`sendMessage()` detects `data.type === 'dashboard'` and calls `renderDashboard(data, container)` instead of rendering plain text. `renderDashboard()` builds:

1. Title bar
2. Optional summary text
3. KPI cards (2-column grid)
4. Chart.js canvases (bar + doughnut)

Chart.js 4.4.3 is loaded via CDN in `index.html`.

### Gantt highlight behavior

`applyHighlights(highlights)` is **always called** after every chat response (even with `[]`), so the Gantt is cleared when the AI returns no highlights. This prevents bars from staying dimmed after unrelated queries or dashboard responses.

When `highlights` is non-empty, `sendMessage()` also calls `scrollToBar()` on the first matching task so the Gantt automatically pans to show that activity.

```js
applyHighlights(data.highlights || []);
if (data.highlights?.length) {
  const normSet = new Set(data.highlights.map(h => h.toLowerCase().trim()));
  const match   = tasks.find(t => normSet.has(t.name.toLowerCase().trim()));
  if (match) scrollToBar(match.id);
}
```

---

## Build constraints

- **No build step** — the page must work as a static file (plain HTML/CSS/JS, CDN libraries only).
- No React, Vue, or other frameworks unless explicitly requested.
- No backend code in this repo — all backend logic lives in n8n.
- JS logic goes in `assets/js/`; do not add inline `<script>` blocks to `index.html`.
