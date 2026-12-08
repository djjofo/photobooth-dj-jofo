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

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

app.post('/upload', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'Image manquante' });

  const base64Data = image.replace(/^data:image\/jpeg;base64,/, '');
  const dateStr = new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).replace(' ', '_').replace(/:/g, '-');
  const filename = `photobooth_${dateStr}.jpg`;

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
    await transporter.sendMail({
      from: `"Photobooth DJ Jofo" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Votre photo souvenir !',
      text: 'Merci de votre visite ! Voici votre photo en pièce jointe.',
      attachments: [{ filename: filename, path: filePath }]
    });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Échec de l’envoi du courriel' });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur actif sur le port ${PORT}`);
});
