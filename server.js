const express = require('express');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3000;

const photosDir = path.join(__dirname, 'public', 'photos');
if (!fs.existsSync(photosDir)) {
  fs.mkdirSync(photosDir, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static('public'));

// Configuration Gmail forcée sur le port 587 (compatible Render)
const transporter = nodemailer.createTransport({
  host: 'https://gmail.com',
  port: 587,
  secure: false, // Obligatoire pour le port 587
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  },
  connectionTimeout: 10000 // Coupe après 10s au lieu de bloquer
});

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

app.post('/send-email', async (req, res) => {
  const { email, filename } = req.body;
  const filePath = path.join(photosDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Photo introuvable (rechargez la page)' });
    }

    await transporter.sendMail({
      from: `"Photobooth DJ Jofo" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Votre photo souvenir !',
      text: 'Merci de votre visite ! Voici votre photo en pièce jointe.',
      attachments: [{ filename: filename, path: filePath }]
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur Gmail:', error);
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur actif sur le port ${PORT}`);
});
