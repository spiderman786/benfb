const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const db = require('./services/db');

['data','public/uploads'].forEach(d => {
  const full = path.join(__dirname, d);
  if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
});

db.init();

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'fbuploadpro-2024',
  resave: false, saveUninitialized: false,
  cookie: { maxAge: 86400000 }
}));

app.use('/', require('./routes/index'));

// Start scheduler (only if not in test mode)
if (process.env.NODE_ENV !== 'test') {
  try {
    require('./services/scheduler').start();
  } catch(e) {
    console.warn('[Scheduler] node-cron not installed, skipping scheduler');
  }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n✅ FBupload Pro → http://localhost:${PORT}`);
  console.log(`   Login: admin@fbuploadpro.com / admin123\n`);
});
