const fs = require('fs');
const path = require('path');
const DATA_DIR = path.join(__dirname, '../data');

const FILES = {
  users: 'users.json', accounts: 'accounts.json',
  pages: 'pages.json', logs: 'logs.json', settings: 'settings.json'
};

function ensureFile(file, def) {
  const fp = path.join(DATA_DIR, file);
  if (!fs.existsSync(fp)) fs.writeFileSync(fp, JSON.stringify(def, null, 2));
}
function read(key) {
  const fp = path.join(DATA_DIR, FILES[key]);
  if (!fs.existsSync(fp)) return key === 'settings' ? {} : [];
  return JSON.parse(fs.readFileSync(fp, 'utf8'));
}
function write(key, data) {
  fs.writeFileSync(path.join(DATA_DIR, FILES[key]), JSON.stringify(data, null, 2));
}
function init() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  ensureFile(FILES.users, [{ id:'1', email:'admin@fbuploadpro.com', password:'admin123', name:'Muhammad Yasin', tokens: 166666666 }]);
  ensureFile(FILES.accounts, []);
  ensureFile(FILES.pages, []);
  ensureFile(FILES.logs, []);
  ensureFile(FILES.settings, { byoc: null, ytdlpPath: 'yt-dlp' });
}
module.exports = { read, write, init };
