import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../src/main.js';
import { Daemon, makeDirs, startDaemon } from './helpers.js';

/**
 * With a token file configured, a websocket connection is taken only when
 * it carries the token. What stands in for a page in a browser is a
 * connection with an Origin and no header of its own: a page cannot set one.
 */
describe('a daemon that asks for a token', () => {
  let d: Daemon;
  const dirs = makeDirs();
  const tokenFile = path.join(dirs.configDir, 'token');

  beforeAll(async () => {
    fs.mkdirSync(dirs.configDir, { recursive: true });
    fs.writeFileSync(tokenFile, 'a-token-for-the-test\n', { mode: 0o600 });
    d = await startDaemon({ dirs, tokenFile });
  });
  afterAll(async () => {
    await d.stop();
  });

  /** How a connection ends: opened, or the status it was refused with. */
  const outcome = (headers: Record<string, string>) =>
    new Promise<string>((resolve) => {
      const ws = new WebSocket(d.url, { headers });
      ws.once('open', () => {
        ws.close();
        resolve('open');
      });
      ws.once('unexpected-response', (_req, res) =>
        resolve(String(res.statusCode)),
      );
      ws.once('error', (err) => resolve(`error: ${err.message}`));
    });

  it('takes a connection that carries the token, and answers it', async () => {
    const ws = new WebSocket(d.url, {
      headers: { authorization: 'Bearer a-token-for-the-test' },
    });
    const hello = await new Promise<any>((resolve, reject) => {
      ws.once('error', reject);
      ws.once('open', () =>
        ws.send(JSON.stringify({ type: 'hello', ref: 1, protocol: 1 })),
      );
      ws.once('message', (data) => resolve(JSON.parse(String(data))));
    });
    ws.close();
    expect(hello.type).toBe('welcome');
  });

  it('refuses one without it, with another, or from a page in a browser', async () => {
    expect(await outcome({})).toBe('401');
    expect(await outcome({ authorization: 'Bearer another-token' })).toBe(
      '401',
    );
    expect(await outcome({ authorization: 'a-token-for-the-test' })).toBe(
      '401',
    );
    expect(await outcome({ origin: 'https://some-page.example' })).toBe('401');
  });

  it('still says it is up to whoever asks', async () => {
    const res = await fetch(`${d.httpUrl}/health`);
    expect(res.status).toBe(200);
  });

  it('does not start with a token file that is empty or not there', async () => {
    const empty = path.join(dirs.configDir, 'empty');
    fs.writeFileSync(empty, '\n');
    const config = { host: '127.0.0.1', port: 0, ...dirs };
    await expect(
      createApp({ ...config, tokenFile: empty }, { quiet: true }),
    ).rejects.toThrow(/empty/);
    await expect(
      createApp(
        { ...config, tokenFile: path.join(dirs.configDir, 'none') },
        { quiet: true },
      ),
    ).rejects.toThrow(/ENOENT/);
  });
});
