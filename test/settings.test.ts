import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  effectiveSettings,
  readSavedSettings,
  settingsPath,
  writeSavedSettings,
} from '../src/settings.ts';

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'settings-'));

  return { directory, cleanup: () => rm(directory, { recursive: true, force: true }) };
}

test('absent session keys inherit saved defaults; null clears them', () => {
  assert.deepEqual(effectiveSettings({}, {}), {});
  assert.deepEqual(effectiveSettings({}, { model: 'p/m', thinking: 'high' }), {
    model: 'p/m',
    thinking: 'high',
  });
  assert.deepEqual(effectiveSettings({ model: 'q/n' }, { model: 'p/m', thinking: 'high' }), {
    model: 'q/n',
    thinking: 'high',
  });
  assert.deepEqual(effectiveSettings({ model: null, thinking: null }, { model: 'p/m' }), {});
});

test('saved settings round-trip and reject unsupported or malformed files', async () => {
  const f = await fixture();

  try {
    assert.deepEqual(readSavedSettings(f.directory), { settings: {} });
    writeSavedSettings(f.directory, { model: 'p/m', thinking: 'max' });
    assert.deepEqual(readSavedSettings(f.directory), {
      settings: { model: 'p/m', thinking: 'max' },
    });
    assert.equal(JSON.parse(await readFile(settingsPath(f.directory), 'utf8')).model, 'p/m');
    await writeFile(settingsPath(f.directory), '{"model": "p/m", "extra": true}');
    assert.match(readSavedSettings(f.directory).error!, /Unsupported settings/);
    await writeFile(settingsPath(f.directory), '{');
    assert.match(readSavedSettings(f.directory).error!, /Invalid JSON/);
    await writeFile(settingsPath(f.directory), '{"model": 42}');
    assert.match(readSavedSettings(f.directory).error!, /Unsupported settings/);
    await rm(join(f.directory, 'durable-subagents'), { recursive: true });
    await mkdir(join(f.directory, 'durable-subagents'), { recursive: true });
    await writeFile(settingsPath(f.directory), '{"thinking": "low"}');
    assert.deepEqual(readSavedSettings(f.directory), { settings: { thinking: 'low' } });
  } finally {
    await f.cleanup();
  }
});
