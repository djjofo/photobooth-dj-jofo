const express = require('express');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');

const app = express();
const PORT = process.env.PORT || 3000;

const photosDir = path.join(__dirname, 'public', 'photos');
if (!fs.existsSync(photosDir)) {
  fs.mkdirSync(photosDir, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static('public'));

// 1. Génération du Code QR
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

// 2. Sauvegarde de la photo sur le serveur Photobooth
app.post('/upload', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'Image manquante' });

  const base64Data = image.replace(/^data:image\/jpeg;base64,/, '');
  const dateStr = new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).replace(' ', '_').replace(/:/g, '-');
  const filename = `photobooth_${dateStr}.jpg`;
  const filePath = path.join(photosDir, filename);

  fs.writeFile(filePath, base64Data, 'base64', (err) => {
    if (err) return res.status(500).json({ error: 'Erreur de sauvegarde' });

    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    const photoUrl = `${protocol}://${host}/photos/${filename}`;

    res.json({ url: photoUrl, filename });
  });
});

// 3. Envoi direct vers votre Diaporama Live (https://onrender.com)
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

    const response = await fetch('https://diaporama-djjofo.onrender.com/upload', {
      method: 'POST',
      body: formData
    });

    if (!response.ok) {
      const errMsg = await response.text();
      return res.status(response.status).json({ error: errMsg });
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
