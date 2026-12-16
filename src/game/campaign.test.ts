import { expect, it } from 'vitest';
import { knownRoom, visiblePath, visibleRoom } from './explore';
import { groupSessions, GAP, recapLines } from './recap';
import type { FloorMap } from './types';

it('only shows connected rooms and hides the exit until discovered', () => {
  const m: FloorMap = { w: 3, h: 1, pos: '0,0', edges: { '0,0|1,0': 1, '1,0|2,0': 1 },
    cells: { '0,0': { t: 'start', v: true }, '1,0': { t: 'stairs' }, '2,0': { t: 'boss' } } };
  expect(knownRoom(m, '1,0')).toBe(true);
  expect(visibleRoom(m, '1,0')).toBeFalsy();
  expect(visiblePath(m, '1,0', '2,0')).toBe(false);
  m.stairsSeen = true;
  expect(visibleRoom(m, '1,0')).toBe(true);
  expect(visibleRoom(m, '2,0')).toBe(true); // a Map Fragment marks even a distant exit
  expect(visiblePath(m, '1,0', '2,0')).toBe(false);
  m.rev = true;
  expect(visiblePath(m, '1,0', '2,0')).toBe(true);
});

it('groups notes and wins chronologically without mixing sessions', () => {
  const entries = [
    { t: GAP + 5, id: '3', who: '', text: 'New session', note: true },
    { t: 2, id: '2', who: '', text: 'The team won a battle!' },
    { t: 1, id: '1', who: '', text: 'We chose to stay', note: true },
  ];
  expect(groupSessions(entries)).toHaveLength(2);
  expect(recapLines(entries, GAP + 6)).toEqual(['We chose to stay', 'The team won a battle!']);
});
