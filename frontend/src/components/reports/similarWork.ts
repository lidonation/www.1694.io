import type { Work } from '@/components/roadmap/projectActivity';

const words = (text: string) =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
const common = new Set(
  'about adds after also cannot does doesn from have into make more page pages show shows that their them then this what when where which with work your'.split(
    ' ',
  ),
);

/** Open work that shares the most words with a draft's summary. */
export function similarWork(summary: string, work: readonly Work[]) {
  const wanted = [...words(summary)].filter((word) => !common.has(word));
  if (!wanted.length) return [];
  return work
    .map((item) => {
      const found = [...words(item.title)];
      const score = wanted.filter((word) =>
        found.some((other) => other.startsWith(word) || word.startsWith(other)),
      ).length;
      return { item, score };
    })
    .filter(({ score }) => score >= Math.min(2, wanted.length))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ item }) => item);
}
