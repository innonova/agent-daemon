import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('uses documented defaults', () => {
    const c = loadConfig({ HOME: '/home/u' });
    expect(c.host).toBe('127.0.0.1');
    expect(c.port).toBe(4267);
    expect(c.maxLineBytes).toBe(10 * 1024 * 1024);
    expect(c.configDir.endsWith('/.config/agent-daemon')).toBe(true);
    expect(c.stateDir.endsWith('/.local/state/agent-daemon')).toBe(true);
  });

  it('keeps config in Roaming and state in Local AppData on Windows', () => {
    const c = loadConfig(
      {
        APPDATA: 'C:\\U\\AppData\\Roaming',
        LOCALAPPDATA: 'C:\\U\\AppData\\Local',
      },
      'win32',
    );
    expect(c.configDir.endsWith('agent-daemon')).toBe(true);
    expect(c.configDir.startsWith('C:\\U\\AppData\\Roaming')).toBe(true);
    expect(c.stateDir.startsWith('C:\\U\\AppData\\Local')).toBe(true);
    // an explicit dir wins on any platform
    expect(
      loadConfig({ AGENT_DAEMON_STATE_DIR: 'D:\\d' }, 'win32').stateDir,
    ).toBe('D:\\d');
  });

  it('asks for a token where a file is named, or the config directory holds one', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-config-'));
    try {
      expect(
        loadConfig({ AGENT_DAEMON_CONFIG_DIR: dir }).tokenFile,
      ).toBeUndefined();
      fs.writeFileSync(path.join(dir, 'token'), 'a-token\n');
      expect(loadConfig({ AGENT_DAEMON_CONFIG_DIR: dir }).tokenFile).toBe(
        path.join(dir, 'token'),
      );
      // one that is named wins
      expect(
        loadConfig({
          AGENT_DAEMON_CONFIG_DIR: dir,
          AGENT_DAEMON_TOKEN_FILE: '/elsewhere/token',
        }).tokenFile,
      ).toBe('/elsewhere/token');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses AGENT_DAEMON_LISTEN', () => {
    expect(loadConfig({ AGENT_DAEMON_LISTEN: '0.0.0.0:80' })).toMatchObject({
      host: '0.0.0.0',
      port: 80,
    });
    expect(loadConfig({ AGENT_DAEMON_LISTEN: '9000' })).toMatchObject({
      host: '127.0.0.1',
      port: 9000,
    });
    expect(() => loadConfig({ AGENT_DAEMON_LISTEN: 'x:abc' })).toThrow(
      'invalid port',
    );
  });

  it('honours directory and limit overrides', () => {
    const c = loadConfig({
      AGENT_DAEMON_CONFIG_DIR: '/c',
      AGENT_DAEMON_STATE_DIR: '/s',
      AGENT_DAEMON_MAX_LINE: '100',
    });
    expect(c).toMatchObject({
      configDir: '/c',
      stateDir: '/s',
      maxLineBytes: 100,
    });
    expect(() => loadConfig({ AGENT_DAEMON_MAX_LINE: '0' })).toThrow(
      'positive',
    );
    expect(() =>
      loadConfig({ AGENT_DAEMON_SLOW_CONSUMER_BYTES: 'Infinity' }),
    ).toThrow('positive');
    expect(loadConfig({ AGENT_DAEMON_PIPE_GRACE_MS: '50' }).pipeGraceMs).toBe(
      50,
    );
  });
});
