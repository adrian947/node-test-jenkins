const http = require('node:http');
const os = require('node:os');

const PORT = Number(process.env.PORT || 3000);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

function createServer() {
  return http.createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ status: 'ok', hostname: os.hostname() }));
      return;
    }

    const details = {
      hostname: os.hostname(),
      host: request.headers.host || '(no enviado)',
      forwardedFor: request.headers['x-forwarded-for'] || '(no enviado)',
      forwardedProto: request.headers['x-forwarded-proto'] || '(no enviado)',
      price: request.headers['x-price'] || '(no enviado)',
      realIp: request.headers['x-real-ip'] || '(no enviado)',
    };
    const rows = Object.entries(details)
      .map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`)
      .join('\n');

    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Node detrás de Nginx</title>
    <style>
      body { max-width: 760px; margin: 3rem auto; padding: 0 1rem; font: 16px/1.5 system-ui, sans-serif; color: #172033; }
      h1 { color: #146c5a; }
      table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; }
      th, td { padding: .7rem; border-bottom: 1px solid #d8dee8; text-align: left; overflow-wrap: anywhere; }
      th { width: 35%; }
      code { background: #eef2f7; padding: .15rem .35rem; border-radius: .25rem; }
    </style>
  </head>
  <body>
    <h1>Node.js detrás de Nginx</h1>
    <p>Esta respuesta la generó el contenedor Node. Cambia las reglas de Nginx y observa los encabezados recibidos.</p>
    <table><tbody>${rows}</tbody></table>
    <p>Prueba también el endpoint <code>/health</code>.</p>
  </body>
</html>`);
  });
}

if (require.main === module) {
  createServer().listen(PORT, '0.0.0.0', () => {
    console.log(`Node escuchando en el puerto ${PORT}`);
  });
}

module.exports = { createServer };
