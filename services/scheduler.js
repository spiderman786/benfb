const cron = require('node-cron');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');
const downloader = require('./downloader');
const fbUploader = require('./fbUploader');

function addLog(entry) {
  const logs = db.read('logs');
  logs.unshift({ id: uuidv4(), timestamp: new Date().toISOString(), ...entry });
  if (logs.length > 500) logs.splice(500);
  db.write('logs', logs);
}

async function processPage(page) {
  if (!page.active || !page.accessToken) {
    addLog({ type: 'error', pageName: page.name || page.fbPageId, message: 'Skipped — inactive or no access token' });
    return;
  }

  addLog({ type: 'info', pageName: page.name || page.fbPageId, message: `Starting: ${page.platform} ← ${page.sourceIdentity} (${page.contentType || 'video'})` });

  let filePath;
  try {
    const result = await downloader.download(page, null);
    filePath = result.filePath;
    addLog({ type: 'info', pageName: page.name || page.fbPageId, message: `Downloaded: ${result.filename} (${result.type})` });

    const caption = page.caption || `🎥 New content from ${page.sourceIdentity}`;
    let uploadResult;

    if (result.type === 'image') {
      uploadResult = await fbUploader.uploadPhoto(page.fbPageId, page.accessToken, filePath, caption);
      addLog({ type: 'success', pageName: page.name || page.fbPageId, message: `Photo posted — id: ${uploadResult.id || uploadResult.post_id}` });
    } else {
      uploadResult = await fbUploader.uploadReel(page.fbPageId, page.accessToken, filePath, caption);
      addLog({ type: 'success', pageName: page.name || page.fbPageId, message: `Reel posted — video_id: ${uploadResult.video_id}` });
    }
  } catch (err) {
    addLog({ type: 'error', pageName: page.name || page.fbPageId, message: `Failed: ${err.message}` });
  } finally {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
}

// Determine if a page should post right now based on postsPerDay
function shouldRun(page) {
  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();
  const ppd = page.postsPerDay || 1;
  // Spread posts evenly: e.g. 3/day = every 8 hours
  const intervalHours = Math.floor(24 / ppd);
  return hour % intervalHours === 0 && minute === 0;
}

function start() {
  cron.schedule('0 * * * *', async () => {  // every hour on the hour
    const pages = db.read('pages');
    for (const page of pages) {
      if (shouldRun(page)) {
        processPage(page).catch(err => {
          addLog({ type: 'error', pageName: page.name || page.fbPageId, message: `Unhandled: ${err.message}` });
        });
      }
    }
  });
  console.log('[Scheduler] Started — running hourly checks');
}

module.exports = { start, processPage, addLog };
