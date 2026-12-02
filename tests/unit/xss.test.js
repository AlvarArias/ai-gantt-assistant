import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { installDom } from './dom-fixture.js';

const require = createRequire(import.meta.url);
const PAYLOAD = '<img src=x onerror="alert(1)">';
const BREAKOUT = '"><img src=x onerror="alert(1)">';

function load(file) {
  const path = require.resolve(`../../assets/js/${file}`);
  delete require.cache[path];
  return require(path);
}

const hostile = {
  title: PAYLOAD,
  answer: PAYLOAD,
  data: { kpis: [{ label: PAYLOAD, value: PAYLOAD, color: BREAKOUT }] },
};

const noInjection = el => {
  expect(el.querySelector('img')).toBeNull();
  expect(el.textContent).toContain('<img');
};

describe('XSS protection', () => {
  let ganttArgs, refreshArgs;

  beforeEach(() => {
    installDom();
    global.TEST_MODE = true;
    global.MOCK_GANTT = [{ deliverable: PAYLOAD, start: '2025-01-01', end: '2025-01-10' }];
    global.tasks = [];
    global.ganttInstance = null;
    global.Gantt = vi.fn(function (_selector, tasks) {
      ganttArgs = tasks;
      const inner = document.createElement('div');
      inner.className = 'gantt-container';
      document.getElementById('gantt-container').appendChild(inner);
      this.refresh = next => { refreshArgs = next; };
    });
  });

  it('formatAnswer escapes markup but keeps bold and lists', () => {
    const { formatAnswer } = load('chat.js');
    const div = document.createElement('div');
    div.innerHTML = formatAnswer(`${PAYLOAD}\n- **${PAYLOAD}**`);
    noInjection(div);
    expect(div.querySelector('ul li strong')).not.toBeNull();
  });

  it('chat dashboard renders hostile data as text', () => {
    const { renderDashboard } = load('chat.js');
    const div = document.createElement('div');
    renderDashboard(hostile, div);
    noInjection(div);
  });

  it('dashboard panel renders hostile data as text', () => {
    load('gantt.js').renderDashboardPanel(hostile);
    noInjection(document.getElementById('db-content'));
  });

  it('left panel and Frappe receive safe task names, also after highlighting', async () => {
    const gantt = load('gantt.js');
    await gantt.loadGantt();
    const panel = document.getElementById('gantt-left-panel');
    noInjection(panel);
    expect(panel.querySelector('.lp-name[title]:not(.lp-header *)').getAttribute('title')).toBe(PAYLOAD);
    expect(ganttArgs[0].name).not.toContain('<');

    gantt.applyHighlights([PAYLOAD]);
    expect(refreshArgs[0].name).not.toContain('<');
    expect(refreshArgs[0].custom_class).toBe('bar-highlight');
  });
});
