import { describe, expect, it } from 'vitest';
import {
  DOZE_MS,
  nextSettle,
  REST_MS,
  SETTLE_MS,
  settledState,
  showsTask,
  taskFromStatus,
  taskFromTool,
} from '../src/tasks.js';

describe('taskFromTool', () => {
  it('reads what the agent does from the tool name', () => {
    expect(taskFromTool('gmail')).toBe('write');
    expect(taskFromTool('Google Search')).toBe('search');
    expect(taskFromTool('github')).toBe('code');
    expect(taskFromTool('twilio-voice')).toBe('call');
  });

  it('gives each Claude Code tool its own gesture', () => {
    expect(taskFromTool('terminal')).toBe('code');
    expect(taskFromTool('code-editor')).toBe('code');
    expect(taskFromTool('file-reader')).toBe('search');
    expect(taskFromTool('file-search')).toBe('search');
    expect(taskFromTool('web-fetch')).toBe('search');
    expect(taskFromTool('file-writer')).toBe('write');
    expect(taskFromTool('subagent-call')).toBe('call');
    expect(taskFromTool('spreadsheet')).toBeNull();
  });

  it('says nothing when the name says nothing', () => {
    expect(taskFromTool('calendar')).toBeNull();
    expect(taskFromTool('')).toBeNull();
  });
});

describe('taskFromStatus', () => {
  it('uses the newest tool that tells something', () => {
    expect(taskFromStatus({ state: 'working', tools: ['gmail', 'browser'] })).toBe('search');
    expect(taskFromStatus({ state: 'working', tools: ['browser', 'gmail', 'calendar'] })).toBe(
      'write',
    );
  });

  it('thinking with no telling tool is working out an answer', () => {
    expect(taskFromStatus({ state: 'thinking' })).toBe('think');
    expect(taskFromStatus({ state: 'thinking', tools: ['calendar'] })).toBe('think');
  });

  it('working with no telling tool shows no task', () => {
    expect(taskFromStatus({ state: 'working', tools: ['calendar'] })).toBeNull();
  });

  it('never shows a task outside thinking and working', () => {
    for (const state of ['idle', 'waiting', 'blocked', 'done', 'tired', 'sleeping'] as const) {
      expect(showsTask(state)).toBe(false);
      expect(taskFromStatus({ state, tools: ['gmail'] })).toBeNull();
    }
  });
});

describe('settledState', () => {
  const at = '2026-12-06T12:00:00.000Z';
  const t = Date.parse(at);

  it('shows done for a while, then the agent is free again', () => {
    expect(settledState({ state: 'done', updatedAt: at }, t + 1000)).toBe('done');
    expect(settledState({ state: 'done', updatedAt: at }, t + SETTLE_MS)).toBe('idle');
  });

  it('dozes off after a long time with no news, when it was free', () => {
    expect(settledState({ state: 'idle', updatedAt: at }, t + DOZE_MS - 1)).toBe('idle');
    expect(settledState({ state: 'idle', updatedAt: at }, t + DOZE_MS)).toBe('sleeping');
    expect(settledState({ state: 'done', updatedAt: at }, t + DOZE_MS)).toBe('sleeping');
  });

  it('lets tired rest: free after a while with no news, then asleep', () => {
    expect(settledState({ state: 'tired', updatedAt: at }, t + REST_MS - 1)).toBe('tired');
    expect(settledState({ state: 'tired', updatedAt: at }, t + REST_MS)).toBe('idle');
    expect(settledState({ state: 'tired', updatedAt: at }, t + DOZE_MS)).toBe('sleeping');
    expect(nextSettle({ state: 'tired', updatedAt: at }, t)).toBe(REST_MS);
    expect(nextSettle({ state: 'tired', updatedAt: at }, t + REST_MS)).toBe(DOZE_MS - REST_MS);
  });

  it('never changes any other state, however old', () => {
    for (const state of ['waiting', 'blocked', 'working', 'thinking'] as const) {
      expect(settledState({ state, updatedAt: at }, t + 10 * DOZE_MS)).toBe(state);
    }
    expect(settledState({ state: 'idle', updatedAt: 'not a date' }, t)).toBe('idle');
  });

  it('says when the shown state will change next', () => {
    expect(nextSettle({ state: 'done', updatedAt: at }, t)).toBe(SETTLE_MS);
    expect(nextSettle({ state: 'done', updatedAt: at }, t + SETTLE_MS)).toBe(DOZE_MS - SETTLE_MS);
    expect(nextSettle({ state: 'idle', updatedAt: at }, t + 1000)).toBe(DOZE_MS - 1000);
    expect(nextSettle({ state: 'idle', updatedAt: at }, t + DOZE_MS)).toBeNull();
    expect(nextSettle({ state: 'working', updatedAt: at }, t)).toBeNull();
  });
});
