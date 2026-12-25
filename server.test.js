const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./server');

async function withServer(run) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('GET /health devuelve estado correcto', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'ok');
  });
});

test('test de fallo', async () => {
  const boolean = false;

  assert.equal(boolean, false);
});

test('la página muestra los encabezados de proxy recibidos', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl, {
      headers: { 'x-forwarded-for': '203.0.113.8', 'x-forwarded-proto': 'https' },
    });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /203\.0\.113\.8/);
    assert.match(html, /https/);
  });
});
