const paragraph = (text) => ({ type: 'paragraph', text });
const equal = (text) => ({
  before: paragraph(text),
  after: paragraph(text),
  runs: [{ kind: 'equal', text }],
});
const whole = (kind, changeNumber, text) => ({
  before: kind === 'removed' ? paragraph(text) : null,
  after: kind === 'added' ? paragraph(text) : null,
  runs: [{ kind, changeNumber, text }],
});
const article = (roman) => ({
  slug: `article-${roman.toLowerCase()}`,
  label: `Article ${roman}`,
  title: null,
});
const section = (n, kind, blocks, fields) => ({
  id: `s-${n}-section-${n}`,
  slug: `section-${n}`,
  heading: `Section ${n}`,
  part: article('I'),
  kind,
  moved: false,
  was: null,
  wordingNowIn: null,
  blocks,
  ...fields,
});
function comparisonState(from, to, unavailable) {
  if (from === to) return 'same_version';
  if (unavailable.length) return 'unavailable';
  // Any pair with v2.3 stands in for two versions with the same text.
  if (from === '2.3' || to === '2.3') return 'no_differences';
  return 'compared';
}

export function compareFixture(versions, query) {
  const select = (side) => versions.find(({ id }) => id === query.get(side));
  const a = select('from');
  const b = select('to');
  if (!a || !b) return;
  const checked = (version) => ({
    ...version,
    textCheck: version.id === 'interim' ? 'unreachable' : 'match',
    textSource: null,
  });
  const from = checked(a);
  const to = checked(b);
  const unavailable = ['from', 'to'].filter(
    (side) => ({ from, to })[side].textCheck === 'unreachable',
  );
  const state = comparisonState(a.id, b.id, unavailable);
  const base = {
    state,
    from,
    to,
    unavailable: state === 'unavailable' ? unavailable : [],
    counts: { changed: 0, added: 0, removed: 0, moved: 0 },
    changeCount: 0,
    sections: [],
  };
  if (state !== 'compared') return base;
  const removed = 'a former rule';
  const added = 'a revised rule';
  const long = `${'constitutional '.repeat(97)}${'unbroken'.repeat(60)}`;
  return {
    ...base,
    counts: { changed: 0, added: 1, removed: 1, moved: 2 },
    changeCount: 3,
    sections: [
      section(1, 'same', [equal('Unchanged section one.')]),
      section(2, 'same', [equal('Unchanged section two.')]),
      section(
        3,
        'changed',
        [
          equal('Unchanged first paragraph.'),
          equal('Unchanged second paragraph.'),
          {
            before: paragraph(`We use ${removed}.`),
            after: paragraph(`We use ${added}.`),
            runs: [
              { kind: 'equal', text: 'We use ' },
              { kind: 'removed', text: removed, changeNumber: 1 },
              { kind: 'added', text: added, changeNumber: 1 },
              { kind: 'equal', text: '.' },
            ],
          },
        ],
        {
          moved: true,
          was: { slug: 'section-9', heading: 'Section 9', part: article('IV') },
        },
      ),
      section(4, 'removed', [whole('removed', 2, long)], {
        changeNumber: 2,
        part: article('II'),
      }),
      section(5, 'added', [whole('added', 3, long)], { changeNumber: 3 }),
      section(6, 'moved', [equal('Pure move.')], {
        moved: true,
        was: { slug: 'section-2', heading: 'Section 2', part: article('IV') },
      }),
    ],
  };
}
