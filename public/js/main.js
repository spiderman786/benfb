// ── Modal helpers ──
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) e.target.classList.remove('open');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
});

// ── Toast ──
function showToast(msg, type = 'success') {
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
  t.innerHTML = `<span>${icon}</span><span>${msg}</span>`;
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 0.3s'; setTimeout(() => t.remove(), 300); }, 3500);
}

// ── Add Page — 2-step modal ──
let selectedAccountId = null;
let selectedPageId = null;
let selectedPageName = null;

function selectAccount(id, el) {
  selectedAccountId = id;
  document.querySelectorAll('#accountList .selectable-item').forEach(i => i.classList.remove('selected'));
  el.classList.add('selected');
  // Load pages for this account
  loadPages(id);
}

async function loadPages(accountId) {
  const list = document.getElementById('pageList');
  list.innerHTML = '<div style="padding:16px;color:var(--text3);text-align:center;font-size:13px">Loading pages...</div>';
  try {
    const res = await fetch(`/api/fb-pages/${accountId}`);
    const data = await res.json();
    if (!data.success || !data.pages.length) {
      list.innerHTML = '<div style="padding:16px;color:var(--text3);text-align:center;font-size:13px">No pages found</div>';
      return;
    }
    list.innerHTML = data.pages.map(p => `
      <div class="selectable-item" onclick="selectPage('${p.id}','${p.name}',this)">
        <div class="selectable-avatar" style="background:linear-gradient(135deg,#f59e0b,#ef4444)">${p.name.charAt(0)}</div>
        <div>
          <div class="selectable-name">${p.name}</div>
          <div class="selectable-id">ID: ${p.id} • ${p.fan_count ? p.fan_count.toLocaleString() + ' followers' : ''}</div>
        </div>
        <div class="radio-dot"></div>
      </div>
    `).join('');
  } catch {
    list.innerHTML = '<div style="padding:16px;color:var(--red);text-align:center;font-size:13px">Failed to load pages</div>';
  }
}

function selectPage(id, name, el) {
  selectedPageId = id;
  selectedPageName = name;
  document.querySelectorAll('#pageList .selectable-item').forEach(i => i.classList.remove('selected'));
  el.classList.add('selected');
}

function goToStep2() {
  if (!selectedAccountId) return showToast('Select a Facebook account first', 'error');
  if (!selectedPageId) return showToast('Select a managed page first', 'error');
  document.getElementById('step1').style.display = 'none';
  document.getElementById('step2').style.display = '';
  document.getElementById('modalStep').textContent = 'Step 2 of 2: Automation Settings';
  document.getElementById('selectedPageDisplay').textContent = selectedPageName;
  // Update step dots
  document.querySelectorAll('.step-dot')[0].className = 'step-dot done';
  document.querySelectorAll('.step-dot')[1].className = 'step-dot active';
  document.getElementById('hiddenPageId').value = selectedPageId;
  document.getElementById('hiddenAccountId').value = selectedAccountId;
}

function goBackStep1() {
  document.getElementById('step2').style.display = 'none';
  document.getElementById('step1').style.display = '';
  document.getElementById('modalStep').textContent = 'Step 1 of 2: Select Page';
  document.querySelectorAll('.step-dot')[0].className = 'step-dot active';
  document.querySelectorAll('.step-dot')[1].className = 'step-dot pending';
}

function resetAddPageModal() {
  selectedAccountId = null; selectedPageId = null; selectedPageName = null;
  goBackStep1();
  document.querySelectorAll('#accountList .selectable-item').forEach(i => i.classList.remove('selected'));
  if(document.getElementById('pageList')) document.getElementById('pageList').innerHTML = '';
}

// ── Connect FB Modal tabs ──
function switchConnectTab(tab) {
  document.querySelectorAll('.connect-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
  document.querySelectorAll('.connect-panel').forEach(p => p.style.display = 'none');
  document.getElementById(`panel-${tab}`).style.display = '';
}

// ── Secret toggle ──
function toggleSecret(id) {
  const inp = document.getElementById(id);
  inp.type = inp.type === 'password' ? 'text' : 'password';
}

// ── Copy magic link ──
function copyMagicLink() {
  const url = document.getElementById('magicLinkUrl').textContent;
  navigator.clipboard.writeText(url).then(() => showToast('Magic link copied!'));
}

// ── Verify FB page token ──
async function verifyPage(id) {
  const btn = document.querySelector(`[data-verify="${id}"]`);
  if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }
  const res = await fetch(`/pages/verify/${id}`, { method: 'POST' });
  const data = await res.json();
  showToast(data.success ? `✅ ${data.name}` : data.message, data.success ? 'success' : 'error');
  if (btn) { btn.disabled = false; btn.textContent = 'Verify'; }
  if (data.success) setTimeout(() => location.reload(), 1200);
}

// ── Reconnect FB account ──
async function reconnectAccount(id) {
  showToast('Refreshing token...', 'info');
}

// ── Delete account ──
async function deleteAccount(id) {
  if (!confirm('Remove this Facebook account?')) return;
  const res = await fetch(`/fb-accounts/delete/${id}`, { method: 'POST' });
  const data = await res.json();
  showToast(data.message, data.success ? 'success' : 'error');
  if (data.success) setTimeout(() => location.reload(), 800);
}

// ── Toggle page active ──
async function togglePage(id) {
  const res = await fetch(`/pages/toggle/${id}`, { method: 'POST' });
  const data = await res.json();
  showToast(data.message);
  setTimeout(() => location.reload(), 600);
}

// ── Check ytdlp ──
async function checkYtdlp() {
  const el = document.getElementById('ytdlpStatus');
  if (el) el.textContent = 'Checking...';
  const res = await fetch('/api/ytdlp-check');
  const data = await res.json();
  if (el) el.innerHTML = data.installed
    ? `<span class="status status-active"><span class="status-dot"></span>yt-dlp ${data.version}</span>`
    : `<span class="status status-inactive">Not installed — pip install yt-dlp</span>`;
}

// ── Save BYOC settings ──
async function saveByoc() {
  const appName = document.getElementById('appName').value.trim();
  const appId = document.getElementById('appId').value.trim();
  const appSecret = document.getElementById('appSecret').value.trim();
  if (!appName || !appId || !appSecret) return showToast('Fill all fields', 'error');
  const res = await fetch('/settings/byoc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appName, appId, appSecret })
  });
  const data = await res.json();
  showToast(data.message, data.success ? 'success' : 'error');
  if (data.success) setTimeout(() => location.reload(), 1000);
}

// ── Search filter for selectable lists ──
function filterList(inputId, listId) {
  const q = document.getElementById(inputId).value.toLowerCase();
  document.querySelectorAll(`#${listId} .selectable-item`).forEach(item => {
    item.style.display = item.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}
