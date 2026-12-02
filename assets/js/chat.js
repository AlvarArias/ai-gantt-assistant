// ── Chat ──────────────────────────────────────────────────────────────────────
const messagesEl = document.getElementById('chat-messages');
const inputEl    = document.getElementById('chat-input');
const sendBtn    = document.getElementById('chat-send');
const statusEl   = document.getElementById('chat-status');

// In the browser escapeHtml is a global from utils.js; under Node it is required here.
if (typeof module !== 'undefined') global.escapeHtml = require('./utils.js').escapeHtml;

function formatAnswer(text) {
  const lines = escapeHtml(text).split('\n');
  let html = '';
  let inList = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${trimmed.slice(2).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      if (trimmed === '') {
        html += '<br>';
      } else {
        const formatted = trimmed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        html += `<p>${formatted}</p>`;
      }
    }
  }
  if (inList) html += '</ul>';
  return html;
}

function appendMessage(role, text) {
  const div = document.createElement('div');
  div.className = `message ${role}`;
  if (role === 'assistant' && text !== '…') {
    div.innerHTML = formatAnswer(text);
  } else {
    const p = document.createElement('p');
    p.textContent = text;
    div.appendChild(p);
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className   = 'chat-status' + (isError ? ' error' : '');
}

function renderDashboard(data, container) {
  container.classList.add('dashboard');

  if (data.title) {
    const title = document.createElement('div');
    title.className = 'dashboard-title';
    title.textContent = data.title;
    container.appendChild(title);
  }

  if (data.answer) {
    const answer = document.createElement('div');
    answer.className = 'dashboard-answer';
    answer.innerHTML = formatAnswer(data.answer);
    container.appendChild(answer);
  }

  if (data.data?.kpis?.length) {
    const grid = document.createElement('div');
    grid.className = 'dashboard-kpis';
    data.data.kpis.forEach(kpi => {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      card.innerHTML = `
        <span class="kpi-value" style="color:${escapeHtml(kpi.color)}">${escapeHtml(kpi.value)}</span>
        <span class="kpi-label">${escapeHtml(kpi.label)}</span>
      `;
      grid.appendChild(card);
    });
    container.appendChild(grid);
  }

  if (data.data?.charts?.length) {
    data.data.charts.forEach(chartDef => {
      const wrap = document.createElement('div');
      wrap.className = 'dashboard-chart';

      const chartTitle = document.createElement('div');
      chartTitle.className = 'chart-title';
      chartTitle.textContent = chartDef.title;
      wrap.appendChild(chartTitle);

      const canvas = document.createElement('canvas');
      canvas.id = `${chartDef.id}-${Date.now()}`;
      wrap.appendChild(canvas);
      container.appendChild(wrap);

      const bgColors = chartDef.colors
        ? chartDef.colors
        : Array(chartDef.labels.length).fill(chartDef.color || '#5b8dee');

      new Chart(canvas, {
        type: chartDef.type,
        data: {
          labels: chartDef.labels,
          datasets: [{
            data:            chartDef.values,
            backgroundColor: bgColors,
            borderColor:     chartDef.type === 'bar' ? 'transparent' : '#1a1d27',
            borderWidth:     chartDef.type === 'bar' ? 0 : 2,
          }]
        },
        options: {
          responsive:          true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: chartDef.type !== 'bar',
              labels:  { color: '#8892a4', font: { size: 11 }, boxWidth: 12 },
            }
          },
          scales: chartDef.type === 'bar' ? {
            x: { ticks: { color: '#8892a4', font: { size: 10 } }, grid: { color: '#2e3248' } },
            y: { ticks: { color: '#8892a4', font: { size: 10 } }, grid: { color: '#2e3248' }, beginAtZero: true },
          } : undefined,
        }
      });
    });
  }
}

const GANTT_CMDS = ['gantt', 'show gantt', 'gantt view', 'vista gantt', 'back to gantt', 'mostrar gantt'];

async function sendMessage(quickText = null) {
  const text = quickText ?? inputEl.value.trim();
  if (!text) return;

  if (!quickText) inputEl.value = '';

  // Local view commands — no AI call needed
  if (GANTT_CMDS.includes(text.toLowerCase().trim())) {
    appendMessage('user', text);
    switchView('gantt');
    appendMessage('assistant', 'Showing Gantt view.');
    setStatus('Ready');
    inputEl.focus();
    return;
  }

  inputEl.disabled = true;
  sendBtn.disabled = true;
  setStatus('Thinking…');

  appendMessage('user', text);
  const loadingDiv = appendMessage('assistant', '…');
  loadingDiv.classList.add('loading');

  try {
    const data = TEST_MODE
      ? await new Promise(resolve =>
          setTimeout(() => {
            resolve(/dashboard/i.test(text)
              ? MOCK_DASHBOARD
              : MOCK_CHAT_RESPONSES[mockChatIndex++ % MOCK_CHAT_RESPONSES.length]);
          }, 800)
        )
      : await fetch(CHAT_ENDPOINT, {
          method:  'POST',
          headers: authHeaders,
          body:    JSON.stringify({ message: text }),
        }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });

    loadingDiv.classList.remove('loading');

    if (data.type === 'dashboard') {
      loadingDiv.innerHTML = '';
      renderDashboard(data, loadingDiv);
      switchView('dashboard');
      renderDashboardPanel(data);
    } else {
      loadingDiv.innerHTML = formatAnswer(data.answer ?? 'No response.');
    }

    applyHighlights(data.highlights || []);

    if (data.highlights?.length) {
      const normSet = new Set(data.highlights.map(h => h.toLowerCase().trim()));
      const match   = tasks.find(t => normSet.has(t.name.toLowerCase().trim()));
      if (match) scrollToBar(match.id);
    }

    setStatus('Ready');

  } catch (err) {
    loadingDiv.classList.remove('loading');
    loadingDiv.classList.add('error');
    loadingDiv.querySelector('p').textContent = `Error: ${err.message}`;
    setStatus('Error', true);

  } finally {
    inputEl.disabled = false;
    sendBtn.disabled = false;
    inputEl.focus();
  }
}

function initChat() {
  sendBtn.addEventListener('click', () => sendMessage());

  inputEl.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  document.querySelectorAll('.btn-quick').forEach(btn =>
    btn.addEventListener('click', () => sendMessage(btn.dataset.cmd))
  );
}

// ── Init ──────────────────────────────────────────────────────────────────────
// Skipped when loaded under Node/CommonJS (unit tests) — only runs in the browser.
if (typeof module === 'undefined') {
  initChat();
}

// ── Exports (for Vitest under Node; no-op in the browser, where `module` is undefined) ──
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatAnswer,
    appendMessage,
    setStatus,
    renderDashboard,
    sendMessage,
    initChat,
    GANTT_CMDS,
  };
}


