import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScreenResult } from '../src/engine/run.ts';
import { groupsOf, SHARED_SCREENS, UNREACHED } from '../src/state/board.ts';

const screens = (links: Record<string, string[]>) => Object.fromEntries(Object.entries(links).map(([id, to]) => [id, { links: to.map((t) => ({ to: t })) } as ScreenResult]));
const groups = (links: Record<string, string[]>, commands: string[][]) =>
  Object.fromEntries(groupsOf(Object.keys(links), commands.map(([name, to]) => ({ name: name!, to: to! })), screens(links)).map((g) => [g.name, g.ids.join(' ')]));

test('a screen is under the command that gets to it soonest, however the flows run into each other', () => {
  const links = {
    player: ['queue', 'lyrics', 'playlist-form'], lyrics: ['player'], queue: ['queue-song', 'player'], 'queue-song': ['queue'],
    playlists: ['playlist', 'playlist-form'], playlist: ['playlists', 'player'], 'playlist-form': ['playlist'], denied: [], lost: ['player'],
  };
  assert.deepEqual(groups(links, [['/play', 'player'], ['/play', 'denied'], ['/queue', 'queue'], ['/lists', 'playlists'], ['/lists', 'denied']]), {
    '/play': 'player lyrics',
    '/queue': 'queue queue-song',
    // As near to /play, but its name says where it belongs.
    '/lists': 'playlists playlist playlist-form',
    [SHARED_SCREENS]: 'denied',
    [UNREACHED]: 'lost',
  });
});

test('a command with no screens of its own keeps its place, and loops and gaps do no harm', () => {
  assert.deepEqual(groups({ form: ['sent'], sent: ['form', 'nowhere'] }, [['/a', 'form'], ['/b', 'form'], ['/c', 'missing']]), { '/a': '', '/b': '', '/c': '', [SHARED_SCREENS]: 'form sent' });
  assert.deepEqual(groups({}, []), {});
});
