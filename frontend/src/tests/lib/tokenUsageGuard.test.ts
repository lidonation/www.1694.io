// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import emotionLegacy from '../../../eslint.emotion-legacy.mjs';

const files = (fs.readdirSync('src', { recursive: true }) as string[])
  .map((file) => path.join('src', file))
  .filter(
    (file) =>
      /\.([jt]sx?|css)$/.test(file) &&
      !/^src\/(tests|dev)\/|\.test\.|tokens\.css$/.test(file),
  );

// Room for something positioned over the box, not spacing between things.
const clearances = new Set(['pe-28', 'pl-[58px]']);
const rawClass =
  /(?<![\w./#-])(?:[^\s"'`{}]+:)?!?-?((gap(?:-[xy])?|space-[xy]|[pm][xytrblse]?)-(\d+(?:\.\d+)?|\[[\d.]+(?:px|rem)\]))!?(?![\w./%-])/g;
const declaration =
  /^\s*(?:padding|margin|gap|row-gap|column-gap)[a-z-]*:([^;]+);/gm;

function rawSpacing(file: string) {
  const text = fs.readFileSync(file, 'utf8');
  const css = file.endsWith('.css');
  const classes = (
    text.match(css ? /@apply[^;]+;/g : /"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? []
  ).flatMap((source) =>
    [...source.matchAll(rawClass)]
      .filter(
        ([, name, utility, value]) =>
          Number(value) !== 0 &&
          !(value === '0.5' && utility.startsWith('m')) &&
          !clearances.has(name),
      )
      .map(([, name]) => name),
  );
  if (!css) return classes;
  const lengths = [...text.matchAll(declaration)].flatMap(([line, value]) =>
    [...value.matchAll(/(?<![\w.])([\d.]+)(px|rem)\b/g)].some(
      ([, size, unit]) => Number(size) * (unit === 'rem' ? 16 : 1) > 2,
    )
      ? [line.trim()]
      : [],
  );
  return [...classes, ...lengths];
}

test('padding, margin and gap use the spacing tokens', () => {
  expect(files.length).toBeGreaterThan(500);
  expect(
    files.flatMap((file) =>
      rawSpacing(file).map((found) => `${file}: ${found}`),
    ),
  ).toEqual([]);
});

// Screens from before the redesign, most of them no longer reachable.
// Shrink-only: delete an entry when its file is redesigned or removed.
const legacy = new Set([
  ...(emotionLegacy as string[]).map((file) => file.replaceAll('\\', '')),
  'src/components/1694.io/HotLinks.tsx',
  'src/components/1694.io/ToastCard.tsx',
  'src/components/1694.io/TranslationBlock.tsx',
  'src/components/Loaders/ProposalIdentityLoader.tsx',
  'src/components/atoms/DRepIdHolder.tsx',
  'src/components/atoms/DotsLoader.tsx',
  'src/components/atoms/DrepDelegatorCard.tsx',
  'src/components/atoms/DrepGovActionSubmitCard.tsx',
  'src/components/atoms/GovernanceLifecycleBadge.tsx',
  'src/components/atoms/GovernanceMetaRow.tsx',
  'src/components/atoms/HoverLinkChip.tsx',
  'src/components/atoms/MetadataUpdateTimelineCard.tsx',
  'src/components/atoms/PostAutoComplete.tsx',
  'src/components/atoms/PostInput.tsx',
  'src/components/atoms/PostVisiblityInput.tsx',
  'src/components/atoms/ProfileDraftStatus.tsx',
  'src/components/atoms/ProfileUploadCard.tsx',
  'src/components/atoms/RecordsNotFound.tsx',
  'src/components/atoms/SearchBar.tsx',
  'src/components/atoms/StatusChip.tsx',
  'src/components/atoms/TabGroup.tsx',
  'src/components/atoms/TextAreaInput.tsx',
  'src/components/atoms/TimerCountDown.tsx',
  'src/components/dreps/notes/NotesPageHeader.tsx',
  'src/components/molecules/BecomeADrepCard.tsx',
  'src/components/molecules/DRepIntroText.tsx',
  'src/components/molecules/DRepMenu.tsx',
  'src/components/molecules/DrepInfoCardRow.tsx',
  'src/components/molecules/GovernanceActionsTable.tsx',
  'src/components/molecules/Pagination.tsx',
  'src/components/molecules/ViewDraftsButton.tsx',
  'src/components/organisms/DRepInfo.tsx',
  'src/components/organisms/GovernanceActionsCard.tsx',
  'src/components/organisms/NewProfile.tsx',
  'src/components/organisms/PickADRep.tsx',
  'src/components/proposals/ProposalIdentity.tsx',
]);
// Colours that belong to someone else's brand, to our logo and artwork, or to
// places CSS variables do not reach.
const brands = new Set([
  'src/app/manifest.ts',
  'src/components/catalyst/catalyst.css',
  'src/components/home/SurveyCarousel.tsx',
  'src/components/molecules/ChatNotifications.tsx',
  'src/components/notifications/NotificationPreferenceGrid.tsx',
  'src/components/ui/ADAHandleChip.tsx',
  'src/components/ui/Logo.tsx',
  'src/components/ui/logo.artwork.tsx',
  'src/hooks/useChatNotifications.ts',
]);
const palette =
  /(?<![\w])(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)(?:\/\d+)?\b/g;
const literalColour =
  /(?<![\w&/#])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3})\b|rgba?\([\d., /%]+\)/gi;
const radius =
  /(?<![\w-])rounded(?:-[trblse]{1,2})?(?:-(?:xs|sm|md|[2-4]?xl|lg|full|\[[^\]]+\]))?(?=[\s"'`])/g;
const textSize = /(?<![\w-])text-(?:xs|sm|base|lg|[2-9]?xl)(?![\w-])/g;
const breakpoint =
  /(?<![@\w-])(?:min|max)-\[(?:48|64|80|96)rem\]:|(?<![@\w-])(?:min|max)-\[(?:768|1024|1280|1536)px\]:/g;

test('colour, radius, type and breakpoints use the design tokens', () => {
  const defined = new Set(
    fs
      .readFileSync('src/assets/styles/typography.css', 'utf8')
      .match(/(?<=@utility )type-[\w-]+/g),
  );
  const found = files
    .filter(
      (file) =>
        /\.([jt]sx|css)$/.test(file) &&
        !legacy.has(file) &&
        !/\/(dev|styles)\//.test(file),
    )
    .flatMap((file) => {
      const text = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|\/\/ .*|variant="rounded"/g, '');
      const strings =
        (file.endsWith('.css')
          ? text.match(/@apply[^;]+;/g)
          : text.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g)
        )?.join('\n') ?? '';
      return [
        ...(brands.has(file)
          ? []
          : [
              ...(strings.match(palette) ?? []),
              ...(text.match(literalColour) ?? []),
            ]),
        ...(strings.match(radius) ?? []),
        ...(strings.match(textSize) ?? []),
        ...(strings.match(breakpoint) ?? []),
        ...(
          strings.match(
            /(?<![\w-])type-(?:title|body|caption|label|mono|action|prose)[\w-]*/g,
          ) ?? []
        ).filter((name) => !defined.has(name)),
      ].map((name) => `${file}: ${name}`);
    });
  expect(found).toEqual([]);
});
