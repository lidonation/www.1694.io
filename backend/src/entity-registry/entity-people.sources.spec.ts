import { describe, expect, it, vi } from 'vitest';
import {
  checkSources,
  pageText,
  sampleSources,
  sourcesOf,
} from './entity-people.sources';

// Every name is invented: no real person may be named in this repository.
const sourced = { basis: 'public_record', recordedOn: '2026-12-31' };
const person = (n: number, name: string, url: string, more: object = {}) => ({
  id: `per_${String(n).padStart(16, '0')}`,
  slug: `invented-${n}`,
  name,
  roles: [
    {
      entityId: 'ent_example',
      kind: 'founder',
      ...sourced,
      evidence: `Named as "Founder & CEO": ${url}`,
    },
  ],
  ...more,
});
const file = (...people: object[]) => ({ people });
const page = (body: string, status = 200) => ({ status, body });

describe('the sources of a people file', () => {
  it('lists every role and link with its address and the words it quotes', () => {
    const input = file(
      person(1, 'Ada Invented', 'https://a.test/team', {
        links: [
          {
            url: 'https://ada.test',
            ...sourced,
            evidence: 'Linked from https://a.test/team.',
          },
        ],
      }),
    );
    expect(sourcesOf(input)).toEqual([
      {
        personId: 'per_0000000000000001',
        name: 'Ada Invented',
        record: 'founder at ent_example',
        url: 'https://a.test/team',
        quote: 'Founder & CEO',
        link: undefined,
      },
      {
        personId: 'per_0000000000000001',
        name: 'Ada Invented',
        record: 'link https://ada.test',
        url: 'https://a.test/team',
        quote: undefined,
        link: 'https://ada.test',
      },
    ]);
  });

  it('reads the words of a page and not its markup or scripts', () => {
    expect(
      pageText(
        '<script>Bo Hidden</script><h2>Ada\n <b>Invented</b></h2><p>Founder &amp; CEO</p>',
      ),
    ).toBe('Ada Invented Founder & CEO');
  });

  it.each([
    ['a comment', '<!-- <p>Ada Invented</p> --><p>Team</p>', 'Team'],
    ['a template', '<template>Ada Invented</template><p>Team</p>', 'Team'],
    ['an attribute', '<a title="1 > 0">Team</a>', 'Team'],
  ])('leaves out %s', (_, html, text) => {
    expect(pageText(html)).toBe(text);
  });

  it.each([
    ['in angle brackets', '<https://a.test/team>', 'https://a.test/team'],
    ['in quotes', '"https://a.test/team".', 'https://a.test/team'],
    ['in brackets', '(https://a.test/team).', 'https://a.test/team'],
    [
      'with its own brackets',
      'https://a.test/team_(core).',
      'https://a.test/team_(core)',
    ],
  ])('reads an address %s', (_, written, url) => {
    const [ada] = file(person(1, 'Ada Invented', 'https://a.test'))
      .people as ReturnType<typeof person>[];
    ada.roles[0].evidence = `Named as "Founder & CEO": ${written}`;
    expect(sourcesOf(file(ada))[0].url).toBe(url);
  });

  it('passes a page that names the person and the role together', async () => {
    const read = vi.fn(async () =>
      page('<h2>ADA INVENTED</h2><p>Founder &amp; CEO</p>'),
    );
    const input = file(
      person(1, 'Ada Invented', 'https://a.test/team'),
      person(2, 'Ada Invented', 'https://a.test/team'),
    );
    expect(await checkSources(input, read)).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['does not open', page('Ada Invented Founder & CEO', 404)],
    ['does not name the person', page('Founder & CEO')],
    ['does not give the role', page('Ada Invented, adviser')],
    [
      'does not give the role',
      page(`Ada Invented ${'word '.repeat(200)} Bo Other, Founder & CEO`),
    ],
    ['does not give the role', page('Ada Invented, Cofounder & CEO')],
    ['does not name the person', page('Ada Inventedson, Founder & CEO')],
  ])('reports a source that %s', async (problem, answer) => {
    const found = await checkSources(
      file(person(1, 'Ada Invented', 'https://a.test/team')),
      async () => answer,
    );
    expect(found.map((f) => f.problem)).toEqual([problem]);
  });

  it.each([
    ['Zoë Invented', 'Zoe\u0308 Invented, Founder & CEO'],
    ['Zoë Invented', 'Zo&euml; Invented, Founder &amp; CEO'],
    ["Ada O'Invented", 'Ada O&rsquo;Invented, Founder & CEO'],
    ['架空花子', '代表架空花子氏 Founder & CEO'],
  ])('finds %s however the page encodes the name', async (name, body) => {
    expect(
      await checkSources(
        file(person(1, name, 'https://a.test/team')),
        async () => page(body),
      ),
    ).toEqual([]);
  });

  it.each([
    ['<a href="https://ada.test/?a=1&amp;b=2">Ada Invented</a>', []],
    ['Ada Invented', ['does not give the link']],
  ])(
    'checks that the source of a link holds it: %s',
    async (body, problems) => {
      const found = await checkSources(
        file(
          person(1, 'Ada Invented', 'https://a.test/team', {
            links: [
              {
                url: 'https://ada.test/?a=1&b=2',
                ...sourced,
                evidence: 'Linked from https://a.test/team',
              },
            ],
          }),
        ),
        async () => page(`${body}, Founder & CEO`),
      );
      expect(found.map((f) => f.problem)).toEqual(problems);
    },
  );

  it('reports a role whose evidence does not quote it', async () => {
    const [ada] = file(person(1, 'Ada Invented', 'https://a.test/team'))
      .people as ReturnType<typeof person>[];
    ada.roles[0].evidence = 'Named on https://a.test/team';
    const found = await checkSources(file(ada), async () =>
      page('Ada Invented, adviser'),
    );
    expect(found.map((f) => f.problem)).toEqual(['is not quoted']);
  });

  it('reports a page that cannot be reached, and checks the others', async () => {
    const found = await checkSources(
      file(
        person(1, 'Ada Invented', 'https://down.test'),
        person(2, 'Bo Invented', 'https://b.test'),
      ),
      async (url) => {
        if (url === 'https://down.test') throw new Error('timeout');
        return page('Bo Invented, Founder & CEO');
      },
    );
    expect(found).toEqual([
      expect.objectContaining({
        personId: 'per_0000000000000001',
        problem: 'does not open',
      }),
    ]);
  });

  it('gives a second reader the same one source in five each time', () => {
    const people = Array.from({ length: 11 }, (_, i) =>
      person(i + 1, `Invented ${i + 1}`, `https://a.test/${i + 1}`),
    );
    const sample = sampleSources(file(...people));
    expect(sample).toHaveLength(3);
    expect(sampleSources(file(...[...people].reverse()))).toEqual(sample);
  });
});
