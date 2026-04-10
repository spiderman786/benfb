const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { execFile } = require('child_process');
const axios = require('axios');
const db = require('../services/db');
const { requireAuth } = require('../middleware/auth');

const GRAPH = 'https://graph.facebook.com/v19.0';

function addLog(entry) {
  const logs = db.read('logs');
  logs.unshift({ id: uuidv4(), timestamp: new Date().toISOString(), ...entry });
  if (logs.length > 500) logs.splice(500);
  db.write('logs', logs);
}

function isToday(ts) {
  return new Date(ts).toDateString() === new Date().toDateString();
}

const EMOJI = { youtube: '▶️', instagram: '📸', tiktok: '🎵', facebook: '📘' };

function buildPageEntry(fbPageId, fbAccountId, platform, sourceIdentity, postsPerDay, timezone, contentType, accessToken) {
  return {
    id: uuidv4(), fbPageId, fbAccountId,
    name: fbPageId,
    platform, sourceIdentity,
    postsPerDay: parseInt(postsPerDay) || 1,
    timezone: timezone || 'UTC',
    contentType: contentType || 'video',
    active: true,
    accessToken: accessToken || '',
    emoji: EMOJI[platform] || '📄',
    addedAt: new Date().toISOString()
  };
}

// ── AUTH ──
router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/overview');
  res.render('login', { error: null });
});
router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.read('users').find(u => u.email === email && u.password === password);
  if (!user) return res.render('login', { error: 'Invalid email or password' });
  req.session.user = { id: user.id, email: user.email, name: user.name, tokens: user.tokens || 0 };
  res.redirect('/overview');
});
router.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });

// ── OVERVIEW ──
router.get(['/', '/overview'], requireAuth, (req, res) => {
  const logs = db.read('logs');
  const pages = db.read('pages');
  const accounts = db.read('accounts');
  res.render('overview', {
    user: req.session.user, active: 'overview',
    recentLogs: logs.slice(0, 12),
    stats: {
      accounts: accounts.length,
      pages: pages.length,
      postsToday: logs.filter(l => l.type === 'success' && isToday(l.timestamp)).length,
      errorsToday: logs.filter(l => l.type === 'error' && isToday(l.timestamp)).length
    }
  });
});

// ── FB ACCOUNTS ──
router.get('/fb-accounts', requireAuth, (req, res) => {
  const accounts = db.read('accounts');
  const settings = db.read('settings');
  res.render('fb-accounts', { user: req.session.user, active: 'fb-accounts', accounts, settings });
});

router.post('/fb-accounts/connect', requireAuth, async (req, res) => {
  const { token, name } = req.body;
  try {
    const r = await axios.get(`${GRAPH}/me`, { params: { fields: 'id,name', access_token: token } });
    const accounts = db.read('accounts');
    if (accounts.find(a => a.fbUserId === r.data.id)) {
      return res.json({ success: false, message: 'Account already connected' });
    }
    const settings = db.read('settings');
    accounts.push({
      id: uuidv4(), name: name || r.data.name, fbUserId: r.data.id,
      accessToken: token, byocAppName: settings.byoc?.appName || '',
      connectedAt: new Date().toISOString()
    });
    db.write('accounts', accounts);
    res.json({ success: true, message: `Connected: ${r.data.name}` });
  } catch (err) {
    res.json({ success: false, message: err.response?.data?.error?.message || err.message });
  }
});

router.post('/fb-accounts/magic-link', requireAuth, (req, res) => {
  const token = uuidv4().replace(/-/g, '');
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
  res.json({ link: `${baseUrl}/fb-connect?token=${token}` });
});

router.post('/fb-accounts/delete/:id', requireAuth, (req, res) => {
  let accounts = db.read('accounts');
  accounts = accounts.filter(a => a.id !== req.params.id);
  db.write('accounts', accounts);
  res.json({ success: true, message: 'Account removed' });
});

// ── PAGES ──
router.get('/pages', requireAuth, (req, res) => {
  const pages = db.read('pages');
  const accounts = db.read('accounts');
  res.render('pages', { user: req.session.user, active: 'pages', pages, accounts });
});

// Single page add
router.post('/pages/add', requireAuth, (req, res) => {
  const { fbPageId, fbAccountId, platform, sourceIdentity, postsPerDay, timezone, contentType } = req.body;
  if (!fbPageId || !sourceIdentity) return res.redirect('/pages');
  const accounts = db.read('accounts');
  const acc = accounts.find(a => a.id === fbAccountId);
  const pages = db.read('pages');
  pages.push(buildPageEntry(fbPageId, fbAccountId, platform, sourceIdentity, postsPerDay, timezone, contentType, acc?.accessToken));
  db.write('pages', pages);
  addLog({ type: 'info', message: `Automation added: ${fbPageId} ← ${sourceIdentity} (${platform}, ${contentType || 'video'})` });
  res.redirect('/pages');
});

// Bulk add — lines: PAGE_ID | SOURCE | PLATFORM | POSTS_PER_DAY | CONTENT_TYPE
router.post('/pages/bulk-add', requireAuth, (req, res) => {
  const { fbAccountId, bulkData, timezone, contentType } = req.body;
  const accounts = db.read('accounts');
  const acc = accounts.find(a => a.id === fbAccountId);
  const pages = db.read('pages');
  const lines = (bulkData || '').split('\n').map(l => l.trim()).filter(Boolean);
  let added = 0;
  for (const line of lines) {
    if (line.startsWith('#')) continue;
    const parts = line.split('|').map(s => s.trim());
    if (parts.length < 2) continue;
    const [pgId, source, plat, ppd, ct] = parts;
    if (!pgId || !source) continue;
    pages.push(buildPageEntry(pgId, fbAccountId, plat || 'instagram', source, parseInt(ppd) || 1, timezone || 'UTC', ct || contentType || 'video', acc?.accessToken));
    added++;
  }
  db.write('pages', pages);
  addLog({ type: 'info', message: `Bulk added ${added} page automation(s)` });
  res.redirect('/pages');
});

// Bulk add from fetched FB pages (3-step modal)
router.post('/pages/bulk-add-fetch', requireAuth, (req, res) => {
  const { fbAccountId, pagesData } = req.body;
  const accounts = db.read('accounts');
  const acc = accounts.find(a => a.id === fbAccountId);
  if (!acc) return res.redirect('/pages');

  let parsed = [];
  try { parsed = JSON.parse(pagesData || '[]'); } catch(e) { return res.redirect('/pages'); }

  const pages = db.read('pages');
  let added = 0;
  for (const pg of parsed) {
    if (!pg.fbPageId || !pg.src) continue;
    const entry = buildPageEntry(pg.fbPageId, fbAccountId, pg.plat || 'youtube', pg.src, parseInt(pg.ppd) || 1, pg.tz || 'UTC', pg.ct || 'video', acc.accessToken);
    entry.name = pg.name || pg.fbPageId;
    entry.emoji = { youtube:'▶️', instagram:'📸', facebook:'📘', tiktok:'🎵' }[pg.plat] || '📄';
    pages.push(entry);
    added++;
  }
  db.write('pages', pages);
  addLog({ type: 'info', message: `Bulk added ${added} page automation(s) via fetch` });
  res.redirect('/pages');
});

router.post('/pages/toggle/:id', requireAuth, (req, res) => {
  const pages = db.read('pages');
  const p = pages.find(x => x.id === req.params.id);
  if (p) p.active = !p.active;
  db.write('pages', pages);
  res.json({ success: true, message: p.active ? 'Automation resumed' : 'Automation paused' });
});

router.post('/pages/delete/:id', requireAuth, (req, res) => {
  let pages = db.read('pages');
  pages = pages.filter(p => p.id !== req.params.id);
  db.write('pages', pages);
  res.redirect('/pages');
});

router.post('/pages/verify/:id', requireAuth, async (req, res) => {
  const pages = db.read('pages');
  const pg = pages.find(p => p.id === req.params.id);
  if (!pg) return res.json({ success: false, message: 'Page not found' });
  try {
    const r = await axios.get(`${GRAPH}/${pg.fbPageId}`, {
      params: { fields: 'id,name,fan_count', access_token: pg.accessToken }
    });
    pg.name = r.data.name;
    pg.fanCount = r.data.fan_count;
    pg.status = 'verified';
    db.write('pages', pages);
    res.json({ success: true, name: r.data.name });
  } catch (err) {
    res.json({ success: false, message: err.response?.data?.error?.message || err.message });
  }
});

// Get FB pages for an account (2-step modal)
router.get('/api/fb-pages/:accountId', requireAuth, async (req, res) => {
  const accounts = db.read('accounts');
  const acc = accounts.find(a => a.id === req.params.accountId);
  if (!acc) return res.json({ success: false, pages: [] });
  try {
    const r = await axios.get(`${GRAPH}/me/accounts`, {
      params: { fields: 'id,name,fan_count,picture', access_token: acc.accessToken }
    });
    res.json({ success: true, pages: r.data.data });
  } catch (err) {
    res.json({ success: false, pages: [], message: err.message });
  }
});

// ── SETTINGS ──
router.get('/settings', requireAuth, (req, res) => {
  const settings = db.read('settings');
  res.render('settings', { user: req.session.user, active: 'settings', settings });
});
router.post('/settings/byoc', requireAuth, (req, res) => {
  const { appName, appId, appSecret } = req.body;
  const settings = db.read('settings');
  settings.byoc = { appName, appId, appSecret };
  db.write('settings', settings);
  res.json({ success: true, message: 'BYOC credentials saved' });
});
router.post('/settings/byoc/remove', requireAuth, (req, res) => {
  const settings = db.read('settings');
  settings.byoc = null;
  db.write('settings', settings);
  db.write('accounts', []);
  res.json({ success: true, message: 'BYOC removed and accounts cleared' });
});
router.post('/settings/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const users = db.read('users');
  const user = users.find(u => u.id === req.session.user.id);
  if (!user || user.password !== currentPassword) return res.json({ success: false, message: 'Current password incorrect' });
  user.password = newPassword;
  db.write('users', users);
  res.json({ success: true, message: 'Password updated' });
});

// ── LOGS ──
router.get('/logs', requireAuth, (req, res) => {
  const logs = db.read('logs');
  res.render('logs', { user: req.session.user, active: 'logs', logs });
});
router.post('/logs/clear', requireAuth, (req, res) => {
  db.write('logs', []);
  res.redirect('/logs');
});

// ── API ──
router.get('/api/ytdlp-check', requireAuth, (req, res) => {
  const settings = db.read('settings');
  execFile(settings.ytdlpPath || 'yt-dlp', ['--version'], { timeout: 5000 }, (err, stdout) => {
    if (err) return res.json({ installed: false });
    res.json({ installed: true, version: stdout.trim() });
  });
});

module.exports = router;
module.exports.addLog = addLog;
