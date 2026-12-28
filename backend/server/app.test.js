import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from './app.js';

const originalPasscode = process.env.ADMIN_PASSCODE;
let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise(resolve => {
  server.close(resolve);
  server.closeAllConnections?.();
}));

afterEach(() => {
  if (originalPasscode === undefined) delete process.env.ADMIN_PASSCODE;
  else process.env.ADMIN_PASSCODE = originalPasscode;
});

const postJson = (path, body, headers = {}) => fetch(baseUrl + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

test('POST /api/admin/bookings returns 503 when ADMIN_PASSCODE is unset', async () => {
  delete process.env.ADMIN_PASSCODE;
  const response = await postJson('/api/admin/bookings', {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Admin passcode is not configured.' });
});

test('POST /api/admin/bookings rejects missing or wrong passcode with 401', async () => {
  process.env.ADMIN_PASSCODE = 'test-passcode';
  for (const headers of [{}, { 'x-admin-passcode': 'wrong' }]) {
    const response = await postJson('/api/admin/bookings', {}, headers);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Incorrect passcode.' });
  }
});

test('POST /api/admin/bookings validates payload after passcode check', async () => {
  process.env.ADMIN_PASSCODE = 'test-passcode';
  const response = await postJson('/api/admin/bookings', {}, { 'x-admin-passcode': 'test-passcode' });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Please complete all booking details.' });
});

test('POST /api/bookings still rejects incomplete payload with 400', async () => {
  const response = await postJson('/api/bookings', {});
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Please complete all booking details.' });
});
