import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { installDom } from './dom-fixture.js';

const require = createRequire(import.meta.url);

// chat.js reads several globals at require-time (messagesEl, inputEl, etc. are
// created top-level via document.getElementById) and depends on TEST_MODE,
// MOCK_CHAT_RESPONSES, mockChatIndex, authHeaders, CHAT_ENDPOINT, tasks,
// applyHighlights, switchView, renderDashboardPanel, scrollToBar — all normally
// supplied by app.js / gantt.js as sibling <script> globals.
function loadChatModule(globals = {}) {
  installDom();

  global.TEST_MODE = false;
  global.authHeaders = { 'Content-Type': 'application/json', 'X-API-Key': 'test-key' };
  global.CHAT_ENDPOINT = 'https://example.test/ai-chat';
  global.MOCK_CHAT_RESPONSES = [];
  global.mockChatIndex = 0;
  global.tasks = [];
  global.applyHighlights = vi.fn();
  global.switchView = vi.fn();
  global.renderDashboardPanel = vi.fn();
  global.scrollToBar = vi.fn();
  global.Chart = vi.fn();

  Object.assign(global, globals);

  // `require` here is Node's native CommonJS loader (via createRequire), which
  // has its own module cache separate from Vitest's `vi.resetModules()`. Clear
  // it manually so each test gets a fresh evaluation of chat.js (re-reading the
  // freshly-installed DOM elements at require-time).
  delete require.cache[require.resolve('../../assets/js/chat.js')];
  return require('../../assets/js/chat.js');
}

describe('formatAnswer', () => {
  let chat;
  beforeEach(() => { chat = loadChatModule(); });

  it('wraps plain text in a <p> tag', () => {
    expect(chat.formatAnswer('Hello world')).toBe('<p>Hello world</p>');
  });

  it('converts **bold** markdown to <strong>', () => {
    expect(chat.formatAnswer('This is **important**.')).toBe('<p>This is <strong>important</strong>.</p>');
  });

  it('converts "- " bullet lines into a <ul><li> list', () => {
    const result = chat.formatAnswer('- First\n- Second');
    expect(result).toBe('<ul><li>First</li><li>Second</li></ul>');
  });

  it('converts "• " bullet lines into a <ul><li> list', () => {
    const result = chat.formatAnswer('• Alpha\n• Beta');
    expect(result).toBe('<ul><li>Alpha</li><li>Beta</li></ul>');
  });

  it('closes the list before a following paragraph', () => {
    const result = chat.formatAnswer('- Item one\nRegular text');
    expect(result).toBe('<ul><li>Item one</li></ul><p>Regular text</p>');
  });

  it('renders an empty line as <br>', () => {
    const result = chat.formatAnswer('Line one\n\nLine two');
    expect(result).toBe('<p>Line one</p><br><p>Line two</p>');
  });

  it('handles an empty string input without throwing', () => {
    expect(() => chat.formatAnswer('')).not.toThrow();
  });

  it('applies bold formatting inside list items too', () => {
    const result = chat.formatAnswer('- **Bold** item');
    expect(result).toBe('<ul><li><strong>Bold</strong> item</li></ul>');
  });
});

describe('appendMessage', () => {
  let chat;
  beforeEach(() => { chat = loadChatModule(); });

  it('appends a user message as plain text', () => {
    const div = chat.appendMessage('user', 'Hi there');
    expect(div.className).toBe('message user');
    expect(div.querySelector('p').textContent).toBe('Hi there');
  });

  it('renders assistant messages through formatAnswer (HTML, not escaped text)', () => {
    const div = chat.appendMessage('assistant', 'Some **bold** text');
    expect(div.innerHTML).toBe('<p>Some <strong>bold</strong> text</p>');
  });

  it('renders the loading placeholder "…" as plain text, not through formatAnswer', () => {
    const div = chat.appendMessage('assistant', '…');
    expect(div.querySelector('p').textContent).toBe('…');
  });

  it('scrolls the messages container to the bottom after appending', () => {
    const messagesEl = document.getElementById('chat-messages');
    Object.defineProperty(messagesEl, 'scrollHeight', { value: 500, configurable: true });
    chat.appendMessage('user', 'test');
    expect(messagesEl.scrollTop).toBe(500);
  });
});

describe('setStatus', () => {
  let chat;
  beforeEach(() => { chat = loadChatModule(); });

  it('sets the status text without the error class by default', () => {
    chat.setStatus('Ready');
    const statusEl = document.getElementById('chat-status');
    expect(statusEl.textContent).toBe('Ready');
    expect(statusEl.className).toBe('chat-status');
  });

  it('adds the error class when isError is true', () => {
    chat.setStatus('Failed', true);
    const statusEl = document.getElementById('chat-status');
    expect(statusEl.textContent).toBe('Failed');
    expect(statusEl.className).toBe('chat-status error');
  });
});

describe('renderDashboard', () => {
  let chat;
  beforeEach(() => {
    chat = loadChatModule();
  });

  it('renders title, answer, KPI cards and chart canvases into the given container', () => {
    const container = document.createElement('div');
    chat.renderDashboard({
      title: 'Risk Dashboard',
      answer: 'Summary',
      data: {
        kpis: [{ label: 'Total', value: 51, color: '#5b8dee' }],
        charts: [
          { id: 'c1', type: 'bar', title: 'Chart 1', labels: ['A'], values: [1], color: '#111111' },
        ],
      },
    }, container);

    expect(container.classList.contains('dashboard')).toBe(true);
    expect(container.querySelector('.dashboard-title').textContent).toBe('Risk Dashboard');
    expect(container.querySelector('.dashboard-answer').innerHTML).toBe('<p>Summary</p>');
    expect(container.querySelectorAll('.kpi-card').length).toBe(1);
    expect(container.querySelectorAll('canvas').length).toBe(1);
    expect(global.Chart).toHaveBeenCalledTimes(1);
  });

  it('omits the title element when data.title is absent', () => {
    const container = document.createElement('div');
    chat.renderDashboard({ answer: 'x', data: {} }, container);
    expect(container.querySelector('.dashboard-title')).toBeNull();
  });

  it('omits KPI/chart sections when data.data is empty', () => {
    const container = document.createElement('div');
    chat.renderDashboard({ title: 'T', data: {} }, container);
    expect(container.querySelector('.dashboard-kpis')).toBeNull();
    expect(container.querySelectorAll('canvas').length).toBe(0);
  });
});

describe('sendMessage', () => {
  let chat;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns immediately without sending anything when the textarea is empty/whitespace', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn();
    // sendMessage() only trims inputEl.value, not an explicit quickText override,
    // so to exercise the "empty" guard we must set the textarea value directly.
    document.getElementById('chat-input').value = '   ';
    await chat.sendMessage();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.message').length).toBe(0);
  });

  it('handles local gantt-view commands without calling the AI endpoint', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn();

    await chat.sendMessage('show gantt');

    expect(global.fetch).not.toHaveBeenCalled();
    expect(global.switchView).toHaveBeenCalledWith('gantt');
    const messages = [...document.querySelectorAll('.message')];
    expect(messages.some(m => m.textContent.includes('show gantt'))).toBe(true);
    expect(messages.some(m => m.textContent.includes('Showing Gantt view.'))).toBe(true);
    expect(document.getElementById('chat-status').textContent).toBe('Ready');
  });

  it('matches local gantt commands case-insensitively', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn();
    await chat.sendMessage('GANTT');
    expect(global.switchView).toHaveBeenCalledWith('gantt');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('POSTs to CHAT_ENDPOINT with the message and applies highlights on success', async () => {
    chat = loadChatModule();
    global.tasks = [{ id: 'task-0', name: 'Kick-off' }];
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ answer: 'The answer', highlights: ['Kick-off'] }),
    });

    await chat.sendMessage('When does kick-off start?');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://example.test/ai-chat',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ message: 'When does kick-off start?' }),
      })
    );
    expect(global.applyHighlights).toHaveBeenCalledWith(['Kick-off']);
    expect(global.scrollToBar).toHaveBeenCalledWith('task-0');
    expect(document.getElementById('chat-status').textContent).toBe('Ready');
  });

  it('clears highlights (calls applyHighlights([])) when the response has none', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ answer: 'No specific match.' }),
    });

    await chat.sendMessage('generic question');

    expect(global.applyHighlights).toHaveBeenCalledWith([]);
    expect(global.scrollToBar).not.toHaveBeenCalled();
  });

  it('renders a dashboard panel when the response type is "dashboard"', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        type: 'dashboard',
        title: 'Risk Dashboard',
        answer: 'Summary',
        highlights: [],
        data: { kpis: [], charts: [] },
      }),
    });

    await chat.sendMessage('dashboard screen');

    expect(global.switchView).toHaveBeenCalledWith('dashboard');
    expect(global.renderDashboardPanel).toHaveBeenCalled();
  });

  it('shows an inline error message and sets error status when the request fails', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await chat.sendMessage('trigger failure');

    const errorMsg = document.querySelector('.message.error');
    expect(errorMsg).not.toBeNull();
    expect(errorMsg.querySelector('p').textContent).toContain('HTTP 500');
    expect(document.getElementById('chat-status').textContent).toBe('Error');
  });

  it('re-enables the input and send button after completion (success or failure)', async () => {
    chat = loadChatModule();
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await chat.sendMessage('trigger failure');

    expect(document.getElementById('chat-input').disabled).toBe(false);
    expect(document.getElementById('chat-send').disabled).toBe(false);
  });

  it('uses MOCK_CHAT_RESPONSES round-robin when TEST_MODE is true', async () => {
    chat = loadChatModule({ TEST_MODE: true });
    global.MOCK_CHAT_RESPONSES = [
      { answer: 'First mock', highlights: [] },
      { answer: 'Second mock', highlights: [] },
    ];
    global.mockChatIndex = 0;

    const promise = chat.sendMessage('anything');
    await vi.runAllTimersAsync();
    await promise;

    const messages = [...document.querySelectorAll('.message.assistant')];
    expect(messages.some(m => m.textContent.includes('First mock'))).toBe(true);
  });
});

describe('initChat', () => {
  it('wires the send button, Enter key, and quick-action buttons to sendMessage', () => {
    const chat = loadChatModule();
    chat.initChat();

    document.getElementById('chat-input').value = 'from click';
    document.getElementById('chat-send').click();
    expect(document.querySelectorAll('.message.user').length).toBe(1);
    expect(document.querySelector('.message.user').textContent).toBe('from click');

    document.getElementById('chat-input').value = 'from enter';
    const enterEvent = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    document.getElementById('chat-input').dispatchEvent(enterEvent);
    expect(document.querySelectorAll('.message.user').length).toBe(2);

    // Shift+Enter must NOT send (allows newline in a multiline textarea).
    document.getElementById('chat-input').value = 'from shift enter';
    const shiftEnterEvent = new window.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
    document.getElementById('chat-input').dispatchEvent(shiftEnterEvent);
    expect(document.querySelectorAll('.message.user').length).toBe(2);

    document.querySelector('.btn-quick[data-cmd="show gantt"]').click();
    expect(global.switchView).toHaveBeenCalledWith('gantt');
  });
});
