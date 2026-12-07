import { describe, expect, it } from 'vitest';
import { SETTLE_MS, settledState, showsTask, taskFromStatus, taskFromTool } from '../src/tasks.js';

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

  it('never changes any other state, however old', () => {
    for (const state of ['waiting', 'blocked', 'working', 'thinking', 'tired'] as const) {
      expect(settledState({ state, updatedAt: at }, t + 10 * SETTLE_MS)).toBe(state);
    }
  });
});
