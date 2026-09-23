import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { GatewayClient } from '../src/gateway-client.js';

test('sends bearer auth and the matching idempotency key', async () => {
  let received;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received = { headers: request.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
    response.writeHead(202, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ id: 'sms_1', status: 'queued' }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address();
    const client = new GatewayClient({
      getBaseUrl: () => `http://127.0.0.1:${port}`,
      getApiKey: () => 'test-secret-key-value',
      timeoutMs: 1_000
    });
    const payload = { clientRequestId: 'request-id', to: '+6281234567890', message: 'Halo', simSlot: 1 };
    const result = await client.sendMessage(payload);
    assert.deepEqual(result, { id: 'sms_1', status: 'queued' });
    assert.equal(received.headers.authorization, 'Bearer test-secret-key-value');
    assert.equal(received.headers['idempotency-key'], payload.clientRequestId);
    assert.deepEqual(received.body, payload);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('distinguishes a structured gateway rejection', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(409, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { code: 'SIM_NOT_AVAILABLE', message: 'SIM 2 tidak aktif.' } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address();
    const client = new GatewayClient({
      getBaseUrl: () => `http://127.0.0.1:${port}`,
      getApiKey: () => 'test-secret-key-value'
    });
    await assert.rejects(() => client.status(), (error) => error.code === 'SIM_NOT_AVAILABLE' && error.status === 409);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
