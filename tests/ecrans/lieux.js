// Où sont le projet, le site d'essai et les captures (tests/sortie, jamais enregistré)
const path = require('path'), fs = require('fs'); const ROOT = path.resolve(__dirname, '../..'), SHOTS = path.join(ROOT, 'tests/sortie'); fs.mkdirSync(SHOTS, { recursive: true });
module.exports = { ROOT, SHOTS, SITE: process.env.SITE || 'http://localhost:8766' };
