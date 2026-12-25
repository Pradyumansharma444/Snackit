import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitForAuth } from '../src/lib/api.ts';

test('a late provider response cannot advance a timed-out login', async () => {
  const controller = new AbortController();
  let finish!: () => void;
  const provider = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let advanced = false;
  const attempt = waitForAuth(provider, controller.signal).then(() => {
    advanced = true;
  });
  controller.abort();
  await assert.rejects(attempt, /timed out/);
  finish();
  await provider;
  assert.equal(advanced, false);
  const retry = new AbortController();
  assert.equal(await waitForAuth(Promise.resolve('ok'), retry.signal), 'ok');
});

test('provider errors are preserved for the login form', async () => {
  const error = new Error('Popup closed');
  await assert.rejects(
    waitForAuth(Promise.reject(error), new AbortController().signal),
    error
  );
});
