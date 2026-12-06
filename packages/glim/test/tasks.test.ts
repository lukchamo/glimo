import { describe, expect, it } from 'vitest';
import { showsTask, taskFromStatus, taskFromTool } from '../src/tasks.js';

describe('taskFromTool', () => {
  it('reads what the agent does from the tool name', () => {
    expect(taskFromTool('gmail')).toBe('write');
    expect(taskFromTool('Google Search')).toBe('search');
    expect(taskFromTool('github')).toBe('code');
    expect(taskFromTool('twilio-voice')).toBe('call');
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
