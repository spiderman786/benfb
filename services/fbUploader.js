const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');

const GRAPH = 'https://graph.facebook.com/v19.0';

// Upload video as Reel
async function uploadReel(pageId, token, filePath, caption) {
  const initRes = await axios.post(`${GRAPH}/${pageId}/video_reels`, {
    upload_phase: 'start', access_token: token
  });
  const { video_id, upload_url } = initRes.data;
  const fileStream = fs.createReadStream(filePath);
  const fileSize = fs.statSync(filePath).size;
  await axios.post(upload_url, fileStream, {
    headers: { 'Authorization': `OAuth ${token}`, 'offset': '0', 'file_size': String(fileSize), 'Content-Type': 'application/octet-stream' },
    maxBodyLength: Infinity, maxContentLength: Infinity
  });
  const finish = await axios.post(`${GRAPH}/${pageId}/video_reels`, {
    upload_phase: 'finish', video_id, access_token: token,
    video_state: 'PUBLISHED', description: caption
  });
  return { video_id, result: finish.data };
}

// Upload regular video
async function uploadVideo(pageId, token, filePath, caption) {
  const form = new FormData();
  form.append('source', fs.createReadStream(filePath));
  form.append('description', caption);
  form.append('access_token', token);
  const res = await axios.post(`${GRAPH}/${pageId}/videos`, form, {
    headers: form.getHeaders(), maxBodyLength: Infinity, maxContentLength: Infinity, timeout: 600000
  });
  return res.data;
}

// Upload image / photo
async function uploadPhoto(pageId, token, filePath, caption) {
  const form = new FormData();
  form.append('source', fs.createReadStream(filePath));
  form.append('caption', caption);
  form.append('access_token', token);
  const res = await axios.post(`${GRAPH}/${pageId}/photos`, form, {
    headers: form.getHeaders(), maxBodyLength: Infinity, maxContentLength: Infinity, timeout: 120000
  });
  return res.data;
}

// Upload URL-referenced photo (no local download needed)
async function uploadPhotoByUrl(pageId, token, imageUrl, caption) {
  const res = await axios.post(`${GRAPH}/${pageId}/photos`, {
    url: imageUrl, caption, access_token: token
  });
  return res.data;
}

// Verify token + get page info
async function verifyToken(pageId, token) {
  const r = await axios.get(`${GRAPH}/${pageId}`, {
    params: { fields: 'id,name,fan_count,picture', access_token: token }
  });
  return r.data;
}

// Get pages from a user token
async function getMyPages(userToken) {
  const r = await axios.get(`${GRAPH}/me/accounts`, { params: { access_token: userToken } });
  return r.data.data;
}

module.exports = { uploadReel, uploadVideo, uploadPhoto, uploadPhotoByUrl, verifyToken, getMyPages };
