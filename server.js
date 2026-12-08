const express = require('express');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { google } = require('googleapis');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;
// ==========================================
// CONFIGURATION GOOGLE PHOTOS
// ==========================================
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI || `http://localhost:${PORT}/auth/google/callback`;
const NOM_EVENEMENT = process.env.NOM_EVENEMENT || "Photobooth DJ Jofo";

const API_BASE = 'https://' + 'photoslibrary' + '.' + 'googleapis' + '.' + 'com/v1';
const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const upload = multer({ dest: 'temp_uploads/' });

let googleTokens = null;
let currentAlbumId = null;

if (fs.existsSync('tokens.json')) {
  googleTokens = JSON.parse(fs.readFileSync('tokens.json'));
  oauth2Client.setCredentials(googleTokens);
}

const photosDir = path.join(__dirname, 'public', 'photos');
if (!fs.existsSync(photosDir)) {
  fs.mkdirSync(photosDir, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static('public'));

// 1. Connexion Google Photos (Ouvrir /login avant la soirée)
app.get('/login', (req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.' + 'googleapis.' + 'com/auth/photoslibrary.appendonly']
  });
  res.redirect(url);
});

app.get('/auth/google/callback', async (req, res) => {
  try {
    const { tokens } = await oauth2Client.getToken(req.query.code);
    googleTokens = tokens;
    oauth2Client.setCredentials(tokens);
    fs.writeFileSync('tokens.json', JSON.stringify(tokens));
    currentAlbumId = null;
    res.send('<h1>Connexion à Google Photos réussie !</h1><a href="/">Retourner au Photobooth</a>');
  } catch (err) {
    res.status(500).send('Erreur de connexion Google : ' + err.message);
  }
});

async function getOrCreateAlbum(accessToken) {
  if (currentAlbumId) return currentAlbumId;
  const response = await axios.post(
    `${API_BASE}/albums`,
    { album: { title: NOM_EVENEMENT } },
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  currentAlbumId = response.data.id;
  return currentAlbumId;
}

async function saveToGooglePhotos(filePath, filename) {
  if (!googleTokens) return;
  try {
    const { token } = await oauth2Client.getAccessToken();
    const albumId = await getOrCreateAlbum(token);
    const fileData = fs.readFileSync(filePath);

    const uploadRes = await axios.post(`${API_BASE}/uploads`, fileData, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-type': 'application/octet-stream',
        'X-Goog-Upload-File-Name': filename,
        'X-Goog-Upload-Protocol': 'raw'
      }
    });

    await axios.post(
      `${API_BASE}/mediaItems:batchCreate`,
      {
        albumId,
        newMediaItems: [{
          description: `Photobooth - ${NOM_EVENEMENT}`,
          simpleMediaItem: { uploadToken: uploadRes.data }
        }]
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    console.log('Photo sauvegardée dans Google Photos :', filename);
  } catch (err) {
    console.error('Erreur Google Photos:', err.response ? err.response.data : err.message);
  }
}

// 2. Génération du Code QR
app.get('/qr', async (req, res) => {
  const text = req.query.text;
  if (!text) return res.status(400).send('Texte manquant');
  try {
    res.setHeader('Content-Type', 'image/png');
    await QRCode.toFileStream(res, text, { width: 250, margin: 1 });
  } catch (err) {
    res.status(500).send('Erreur QR');
  }
});

// 3. Sauvegarde de la photo + envoi automatique vers Google Photos
app.post('/upload', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'Image manquante' });

  const base64Data = image.replace(/^data:image\/jpeg;base64,/, '');
  const dateStr = new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).replace(' ', '_').replace(/:/g, '-');
  const filename = `photobooth_${dateStr}.jpg`;
  const filePath = path.join(photosDir, filename);

  fs.writeFile(filePath, base64Data, 'base64', (err) => {
    if (err) return res.status(500).json({ error: 'Erreur de sauvegarde' });

    // Sauvegarde automatique dans Google Photos en arrière-plan
    saveToGooglePhotos(filePath, filename);

    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    const photoUrl = `${protocol}://${host}/photos/${filename}`;

    res.json({ url: photoUrl, filename });
  });
});

// 4. Envoi direct vers votre Diaporama Live
app.post('/send-to-live', async (req, res) => {
  const { filename } = req.body;
  const filePath = path.join(photosDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Photo introuvable sur le serveur' });
    }

    const fileBuffer = fs.readFileSync(filePath);
    const formData = new FormData();
    const blob = new Blob([fileBuffer], { type: 'image/jpeg' });
    formData.append('photos', blob, filename);

    const response = await fetch('https://onrender.com', {
      method: 'POST',
      body: formData
    });

    const responseText = await response.text();
    if (!response.ok) {
      const cleanError = responseText.includes('<html') 
        ? 'Le serveur Diaporama démarre, réessayez dans 10 secondes.' 
        : responseText;
      return res.status(response.status).json({ error: cleanError });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Erreur envoi Live:', err);
    res.status(500).json({ error: 'Impossible de joindre le serveur Diaporama Live' });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur actif sur le port ${PORT}`);
});
