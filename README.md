# Project Dashboard: Gantt chart + AI chat

A static single-page app that shows a project timeline next to an AI assistant. Ask about the project and the relevant deliverables are highlighted on the chart.

![Gantt chart with the AI assistant highlighting a deliverable](docs/gantt.png)

![Risk dashboard with KPIs and charts](docs/dashboard.png)

*Screenshots use fictional demo data.*

## Features

- Gantt chart with Day / Week / Month views, drag-to-scroll and a synced side panel
- AI chat that highlights and scrolls to the deliverables it mentions
- Risk dashboard (KPIs and charts) generated from a chat request
- Demo mode with fictional data, no backend required

## Architecture

```
Google Sheets ──► n8n workflows ──► static frontend (Cloudflare Pages)
                      │
                    OpenAI
```

- **Frontend:** plain HTML, CSS and JavaScript, no build step. [Frappe Gantt](https://frappe.io/gantt) and Chart.js from a CDN.
- **Backend:** two n8n webhooks (not included in this repository). Request and response shapes are documented in [CLAUDE.md](CLAUDE.md).

## Run the demo

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000>. Without `assets/js/config.js` the app uses mock data (the browser logs a harmless 404 for that file). An internet connection is needed for the CDN libraries.

## Connect your own backend

Copy `assets/js/config.example.js` to `assets/js/config.js` and fill in your values.

## Tests

```bash
npm install
npm test
```

## Engineering notes

- Frappe Gantt 0.6.1 can compute the end of the grid incorrectly and hide late bars; tasks are sorted and `gantt_end` is overridden.
- Frappe wraps the SVG in its own scroll container, so scrolling has to target that element.
- Spreadsheet dates are normalized to `YYYY-MM-DD` before rendering.

## Security

AI answers and spreadsheet values are HTML-escaped before rendering, including the task names handed to Frappe Gantt (see `tests/unit/xss.test.js`).

Any key in `config.js` is visible to whoever can load the page. This design assumes the site is behind an access layer such as Cloudflare Access, and that the webhooks are protected and rate limited. It is not suitable as-is for a public deployment with a real backend.

## About

Published version of a private project, with infrastructure identifiers removed and fictional demo data. Built with AI assistance; `CLAUDE.md` holds the project instructions used.

## License

[MIT](LICENSE)
