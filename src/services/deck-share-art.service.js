'use strict';
/* Endpoint para a composição Canvas: entrega artes públicas do YGOPRODeck
 * pela mesma origem, evitando canvas contaminado por CORS.
 * URL de destino fixa; nenhum hostname ou caminho é recebido do navegador. */
const https = require('node:https');
const { Agent } = https;
const imageAgent = new Agent({ keepAlive: true, maxSockets: 8 });
const MAX_ART_BYTES = 512 * 1024;
const ART_TIMEOUT_MS = 7500;
function normalizedPasscode(value) {
  const id = String(value || '');
  return /^[1-9][0-9]{0,9}$/.test(id) ? id : null;
}
function upstreamArtPath(id) { return `/images/cards_small/${id}.jpg`; }
function sendDeckShareCardArt(req, res) {
  const id = normalizedPasscode(req.params?.id);
  if (!id) return res.status(400).json({ error: 'Identificador de carta inválido.' });
  const upstream = https.get({ hostname:'images.ygoprodeck.com', path: upstreamArtPath(id), protocol:'https:', port:443,
    agent: imageAgent, timeout: ART_TIMEOUT_MS, headers: { Accept:'image/jpeg', 'User-Agent':'MetaDuel-DeckShare/1.0' } }, response => {
    if (response.statusCode !== 200 || !/^image\/jpeg\b/i.test(String(response.headers['content-type'] || ''))) {
      response.resume();
      if (!res.headersSent) res.status(502).type('text/plain').send('Imagem indisponível.');
      return;
    }
    const chunks=[]; let total=0;
    response.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_ART_BYTES) {
        response.destroy(new Error('Imagem acima do limite de tamanho.'));
        return;
      }
      chunks.push(chunk);
    });
    response.on('end', () => {
      if (res.headersSent) return;
      const image=Buffer.concat(chunks);
      if (image.length < 4 || image[0]!==0xff || image[1]!==0xd8) return res.status(502).type('text/plain').send('Imagem inválida.');
      res.set('Cache-Control','public, max-age=86400');
      res.type('jpeg').send(image);
    });
    response.on('error', () => { if (!res.headersSent) res.status(502).type('text/plain').send('Imagem indisponível.'); });
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Tempo limite ao carregar a carta.')));
  upstream.on('error', () => { if (!res.headersSent) res.status(502).type('text/plain').send('Imagem indisponível.'); });
}
module.exports = { normalizedPasscode, upstreamArtPath, sendDeckShareCardArt, MAX_ART_BYTES };
