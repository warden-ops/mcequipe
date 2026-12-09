/**
 * Serveur autonome du relais infolettres (derriere nginx, ecoute sur 127.0.0.1 seulement).
 * Variables d'environnement (fichier /etc/mc-infolettre.env sur le serveur) : GHL_PIT, GHL_LOCATION_ID, PORT.
 */
const http = require('node:http');
const handler = require('../api/infolettre.js');

const port = Number(process.env.PORT || 8796);
const ROUTES = new Set(['/api/infolettre', '/mcequipe/api/infolettre']);

http.createServer(async (req, res) => {
  const path = (req.url || '').split('?')[0];
  if (path === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (!ROUTES.has(path)) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"ok":false}'); return; }
  try { await handler(req, res); } catch { if (!res.headersSent) res.writeHead(500); res.end('{"ok":false}'); }
}).listen(port, '127.0.0.1', () => console.log(`infolettre relay on 127.0.0.1:${port}`));
