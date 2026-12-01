import { beforeEach, expect, test } from 'vitest';
import { createElement } from 'react';
import { record, entries, reset } from '../../capture/registry.mjs';
import { visibleKeys } from '../../capture/visibleKeys';

beforeEach(() => reset());
test('records plain, ICU and rich output without changing it or recording other locales', () => {
  record('!.preferences.title', 'Preferences', 'en');
  record('timeline.count', ['2 ', createElement('b', {}, 'events')], 'en');
  record('preferences.title', 'Einstellungen', 'de');
  expect(entries()).toEqual([
    { key: 'preferences.title', text: 'Preferences', locale: 'en' },
    { key: 'timeline.count', text: '2 events', locale: 'en' },
  ]);
});
test('only associates resolved strings present in exposed screenshot content', () => {
  document.body.innerHTML =
    '<p>Preferences</p><p style="display:none">Hidden</p><input placeholder="Search"><p>Unrelated</p>';
  // jsdom has no layout; browser checks separately exercise real geometry.
  const visible = (el: Element) => (el as HTMLElement).style.display !== 'none';
  expect(
    visibleKeys(
      document,
      [
        { key: 'preferences.title', text: 'Preferences', locale: 'en' },
        { key: 'a.hidden', text: 'Hidden', locale: 'en' },
        { key: 'a.search', text: 'Search', locale: 'en' },
        { key: 'a.absent', text: 'Absent', locale: 'en' },
      ],
      visible,
    ),
  ).toEqual(['a.search', 'preferences.title']);
});
test('does not associate a short string that only occurs inside a longer word', () => {
  document.body.innerHTML = '<p>Votes cast</p><p>Notes</p><button>No</button>';
  expect(
    visibleKeys(
      document,
      [
        { key: 'a.vote', text: 'Vote', locale: 'en' },
        { key: 'a.note', text: 'Note', locale: 'en' },
        { key: 'a.no', text: 'No', locale: 'en' },
        { key: 'a.cast', text: 'Votes cast', locale: 'en' },
      ],
      () => true,
    ),
  ).toEqual(['a.cast', 'a.no']);
});
