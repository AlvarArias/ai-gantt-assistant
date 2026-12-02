// ── Config ────────────────────────────────────────────────────────────────────
// API_KEY, GANTT_ENDPOINT, CHAT_ENDPOINT are defined in config.js (gitignored)
// Demo mode (mock data, no backend) is used when config.js is missing or unfilled.
const TEST_MODE = typeof API_KEY === 'undefined' || API_KEY === 'YOUR_API_KEY_HERE';

const authHeaders = {
  'Content-Type': 'application/json',
  'X-API-Key': TEST_MODE ? '' : API_KEY,
};

// ── Test data ─────────────────────────────────────────────────────────────────
// Demo dates are relative to today, so the chart always opens on current work.
function daysFromToday(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const MOCK_GANTT = [
  ['Kick-off',             -45, -41],
  ['UI/UX design',         -38, -13],
  ['Backend development',  -31,  22],
  ['Frontend development', -10,  36],
  ['QA & testing',          25,  50],
  ['Production release',    53,  57],
].map(([deliverable, from, to]) => ({
  deliverable, start: daysFromToday(from), end: daysFromToday(to),
}));

const MOCK_CHAT_RESPONSES = [
  {
    answer: 'Backend development is in progress. It is the longest task in the project.',
    highlights: ['Backend development'],
  },
  {
    answer: 'QA & testing and the production release are the final phases. QA starts before frontend work ends.',
    highlights: ['QA & testing', 'Production release'],
  },
  {
    answer: 'The project began with the kick-off, followed by UI/UX design.',
    highlights: ['Kick-off', 'UI/UX design'],
  },
];
let mockChatIndex = 0;

const MOCK_DASHBOARD = {
  type: 'dashboard',
  title: 'Risk Dashboard (demo data)',
  answer: 'Fictional figures for demonstration.',
  highlights: [],
  data: {
    kpis: [
      { label: 'Total risks', value: 12, color: '#5b8dee' },
      { label: 'High',        value: 3,  color: '#e05252' },
      { label: 'Medium',      value: 5,  color: '#f6a623' },
      { label: 'Low',         value: 4,  color: '#27ae60' },
    ],
    charts: [
      { id: 'by-category', type: 'bar', title: 'Risks by category',
        labels: ['Technical', 'Schedule', 'Budget'], values: [6, 4, 2], color: '#5b8dee' },
      { id: 'by-severity', type: 'doughnut', title: 'By severity',
        labels: ['High', 'Medium', 'Low'], values: [3, 5, 4],
        colors: ['#e05252', '#f6a623', '#27ae60'] },
    ],
  },
};

// ── State ─────────────────────────────────────────────────────────────────────
let ganttInstance = null;
let tasks = [];
