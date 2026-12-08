const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const photosDir = path.join(__dirname, 'public', 'photos');
if (!fs.existsSync(photosDir)) {
  fs.mkdirSync(photosDir, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static('public'));

// 1. Sauvegarde de la photo avec la date et l'heure du Québec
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

// 2. Envoi de la photo via l'API Brevo (300 courriels gratuits/jour)
app.post('/send-email', async (req, res) => {
  const { email, filename } = req.body;
  const filePath = path.join(photosDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Photo introuvable (prenez une nouvelle photo)' });
    }

    const fileBase64 = fs.readFileSync(filePath, { encoding: 'base64' });

    const response = await fetch('https://brevo.com', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'Photobooth DJ Jofo', email: process.env.EMAIL_USER },
        to: [{ email: email }],
        subject: 'Votre photo souvenir !',
        htmlContent: '<p>Merci de votre visite ! Voici votre photo souvenir en pièce jointe.</p>',
        attachment: [{ content: fileBase64, name: filename }]
      })
    });

    if (!response.ok) {
      const errData = await response.text();
      console.error('Erreur Brevo:', errData);
      return res.status(500).json({ error: 'Échec Brevo' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur serveur:', error);
    res.status(500).json({ error: 'Erreur lors de l’envoi' });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur actif sur le port ${PORT}`);
});

app.listen(PORT, () => {
  console.log(`Serveur actif sur le port ${PORT}`);
});
