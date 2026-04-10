const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');

const UPLOAD_DIR = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function getYtdlp() {
  const s = db.read('settings');
  return (s && s.ytdlpPath) || 'yt-dlp';
}

// Build source URL from page config
function buildUrl(page) {
  const { platform, sourceIdentity } = page;
  if (sourceIdentity.startsWith('http')) return sourceIdentity;
  switch (platform) {
    case 'youtube':   return `https://www.youtube.com/@${sourceIdentity}/videos`;
    case 'instagram': return `https://www.instagram.com/${sourceIdentity.replace('@','')}/reels/`;
    case 'tiktok':   return `https://www.tiktok.com/@${sourceIdentity.replace('@','')}`;
    case 'facebook':  return `https://www.facebook.com/${sourceIdentity}`;
    default: return sourceIdentity;
  }
}

// Download a single video
function downloadVideo(url, proxy) {
  return new Promise((resolve, reject) => {
    const filename = `${uuidv4()}.mp4`;
    const outputPath = path.join(UPLOAD_DIR, filename);
    const args = [
      url, '-o', outputPath,
      '--no-playlist', '--merge-output-format', 'mp4',
      '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
      '--quiet', '--no-warnings'
    ];
    if (proxy) args.push('--proxy', proxy.url);
    execFile(getYtdlp(), args, { timeout: 300000 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      if (!fs.existsSync(outputPath)) return reject(new Error('File not found after download'));
      resolve({ filePath: outputPath, filename, type: 'video' });
    });
  });
}

// Download images from a post/profile
function downloadImages(url, proxy) {
  return new Promise((resolve, reject) => {
    const outTemplate = path.join(UPLOAD_DIR, `${uuidv4()}_%(autonumber)s.%(ext)s`);
    const args = [
      url, '-o', outTemplate,
      '--write-thumbnail', '--skip-download',  // get thumbnails as images
      '--quiet', '--no-warnings'
    ];
    // Fallback: just download normally and grab any image output
    const args2 = [
      url, '-o', outTemplate,
      '--quiet', '--no-warnings',
      '-f', 'bestvideo[height<=1080]/best'
    ];
    if (proxy) { args.push('--proxy', proxy.url); args2.push('--proxy', proxy.url); }

    execFile(getYtdlp(), args, { timeout: 120000 }, (err) => {
      // Find any downloaded image files
      const files = fs.readdirSync(UPLOAD_DIR)
        .filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f) && f.includes(path.basename(outTemplate).split('_')[0]))
        .map(f => ({ filePath: path.join(UPLOAD_DIR, f), filename: f, type: 'image' }));
      if (files.length > 0) return resolve(files[0]);
      reject(new Error('No images downloaded'));
    });
  });
}

// Main download function — picks method by contentType
function download(page, proxy) {
  const url = buildUrl(page);
  const ct = page.contentType || 'video';
  if (ct === 'image') return downloadImages(url, proxy);
  return downloadVideo(url, proxy); // 'video' or 'both' — video first
}

module.exports = { download, buildUrl };
