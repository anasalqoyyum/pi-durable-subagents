import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Type } from 'typebox';
import { Check } from 'typebox/value';

export const settingsEntryType = 'durable-subagents.settings';

// `null` clears a value for this session, overriding a saved default; an absent key inherits it.
export const settingsEntrySchema = Type.Object({
  model: Type.Optional(Type.Union([Type.String(), Type.Null()])),
  thinking: Type.Optional(Type.Union([Type.String(), Type.Null()])),
});

export type SettingsEntry = { model?: string | null; thinking?: string | null };

export type ModelSettings = { model?: string; thinking?: string };

export const savedSettingsSchema = Type.Object(
  { model: Type.Optional(Type.String()), thinking: Type.Optional(Type.String()) },
  { additionalProperties: false },
);

export function settingsPath(agentDir: string) {
  return join(agentDir, 'durable-subagents', 'config.json');
}

export type SavedSettings = { settings: ModelSettings; error?: string };

export function readSavedSettings(agentDir: string): SavedSettings {
  const path = settingsPath(agentDir);
  let text: string;

  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return { settings: {} };

    return { settings: {}, error: `Cannot read ${path}: ${String(error)}` };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { settings: {}, error: `Invalid JSON in ${path}: ${String(error)}` };
  }

  if (!Check(savedSettingsSchema, parsed))
    return { settings: {}, error: `Unsupported settings in ${path}` };

  return { settings: parsed };
}

export function writeSavedSettings(agentDir: string, settings: ModelSettings) {
  const path = settingsPath(agentDir);

  mkdirSync(join(agentDir, 'durable-subagents'), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
}

export function effectiveSettings(session: SettingsEntry, saved: ModelSettings): ModelSettings {
  const pick = (key: 'model' | 'thinking') => {
    const value = session[key];

    return value === undefined ? saved[key] : (value ?? undefined);
  };

  const settings: ModelSettings = {};

  const model = pick('model');

  const thinking = pick('thinking');

  if (model !== undefined) settings.model = model;

  if (thinking !== undefined) settings.thinking = thinking;

  return settings;
}

export function describeSettings(settings: ModelSettings): string {
  return [
    settings.model ? `model ${settings.model}` : undefined,
    settings.thinking ? `thinking ${settings.thinking}` : undefined,
  ]
    .filter(Boolean)
    .join(', ');
}
