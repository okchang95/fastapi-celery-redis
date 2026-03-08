const API = '';          // 같은 오리진 (FastAPI가 프론트엔드도 서빙)
const POLL_INTERVAL = 2000;

// tasks: { id, status, createdAt }[]
let tasks = [];
let pollTimer = null;

/* ── API calls ─────────────────────────────── */
async function createTask() {
  const btn = document.getElementById('createBtn');
  btn.disabled = true;
  try {
    const res = await fetch(`${API}/tasks`, { method: 'POST' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { task_id } = await res.json();
    tasks.unshift({ id: task_id, status: 'PENDING', createdAt: new Date() });
    showToast('작업이 큐에 등록됐습니다', task_id);
    render();
    schedulePoll();
  } catch (e) {
    showToast(`오류: ${e.message}`, '', true);
  } finally {
    btn.disabled = false;
  }
}

async function pollStatuses() {
  const active = tasks.filter(t => t.status === 'PENDING' || t.status === 'STARTED');
  if (!active.length) return;

  await Promise.all(active.map(async t => {
    try {
      const res = await fetch(`${API}/tasks/${t.id}`);
      if (!res.ok) return;
      const { status } = await res.json();
      t.status = status;
    } catch (_) {}
  }));
  render();
}

/* ── Polling ────────────────────────────────── */
function schedulePoll() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    await pollStatuses();
    const hasActive = tasks.some(t => t.status === 'PENDING' || t.status === 'STARTED');
    if (!hasActive) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }, POLL_INTERVAL);
}

/* ── Render ─────────────────────────────────── */
function render() {
  updateStats();
  const el = document.getElementById('taskList');

  if (!tasks.length) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">📭</div><p>아직 생성된 작업이 없습니다.<br>위 버튼을 눌러 첫 작업을 시작해보세요.</p></div>`;
    return;
  }

  el.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Task ID</th>
          <th>상태</th>
          <th>생성 시각</th>
          <th>경과</th>
        </tr>
      </thead>
      <tbody>
        ${tasks.map(t => `
          <tr>
            <td><span class="task-id"><strong>${t.id.slice(0, 8)}</strong>&hellip;${t.id.slice(-4)}</span></td>
            <td><span class="status status-${t.status}">${t.status}</span></td>
            <td style="color:var(--muted);font-size:.8rem">${fmt(t.createdAt)}</td>
            <td style="color:var(--muted);font-size:.8rem">${elapsed(t.createdAt)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function updateStats() {
  const count = s => tasks.filter(t => t.status === s).length;
  document.getElementById('cnt-total').textContent   = tasks.length;
  document.getElementById('cnt-pending').textContent = count('PENDING');
  document.getElementById('cnt-started').textContent = count('STARTED');
  document.getElementById('cnt-success').textContent = count('SUCCESS');
}

/* ── Helpers ────────────────────────────────── */
function clearDone() {
  tasks = tasks.filter(t => t.status === 'PENDING' || t.status === 'STARTED');
  render();
}

function fmt(d) {
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function elapsed(d) {
  const s = Math.floor((Date.now() - d) / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

let toastTimer;
function showToast(msg, id = '', isErr = false) {
  const t = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  document.getElementById('toast-id').textContent = id;
  t.style.borderColor = isErr ? 'var(--failure)' : 'var(--border)';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

// 경과 시간을 매 초 갱신
setInterval(() => { if (tasks.length) render(); }, 1000);
