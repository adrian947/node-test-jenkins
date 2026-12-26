const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./server');

async function withServer(run, dependencies) {
  const server = createServer(dependencies);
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

test('GET /events guarda un uuid y un timestamp nuevos en cada petición', async () => {
  const saved = [];
  const events = { insertOne: async (document) => { saved.push(document); } };

  await withServer(async (baseUrl) => {
    for (let i = 0; i < 2; i += 1) {
      const response = await fetch(`${baseUrl}/events`);
      const body = await response.json();
      assert.equal(response.status, 201);
      assert.match(body.uuid, /^[0-9a-f-]{36}$/);
      assert.equal(body.uuid, saved[i].uuid);
      assert.equal(body.timestamp, saved[i].timestamp.toISOString());
    }
  }, { events });

  assert.equal(saved.length, 2);
  assert.notEqual(saved[0].uuid, saved[1].uuid);
});

test('GET /events responde 503 si la base de datos falla', async () => {
  const events = { insertOne: async () => { throw new Error('sin conexión'); } };

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/events`);
    assert.equal(response.status, 503);
  }, { events });
});
