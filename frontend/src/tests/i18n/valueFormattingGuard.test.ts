// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';

function files(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  });
}

test('components never pin a formatting locale or call legacy money/date helpers', () => {
  const violations: string[] = [];
  for (const file of [...files('src/components'), ...files('src/app')].filter(
    (file) => /\.tsx?$/.test(file),
  )) {
    const text = fs.readFileSync(file, 'utf8');
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const name = node.expression.getText(source);
        const args = node.arguments ?? [];
        if (
          /Intl\.(NumberFormat|DateTimeFormat|RelativeTimeFormat)$|\.toLocale(DateString|TimeString|String)$/.test(
            name,
          ) &&
          args[0] &&
          ts.isStringLiteral(args[0])
        )
          violations.push(`${file}: fixed locale in ${name}`);
        if (name.endsWith('.toDateString') || name.endsWith('.relativeTime'))
          violations.push(`${file}: implicit English date`);
        if (
          /^(formatAsCurrency|formattedAda|shortNumber|shortNumberWithAnnotation|formatNumberTimeToReadable|formatDateTimeToUTC|formatProposalCardDate|formatIsoTime)$/.test(
            name,
          )
        ) {
          // Unused generic animated counter is not an ada or date presenter.
          if (!file.endsWith('/DRepMetricCard.tsx'))
            violations.push(`${file}: legacy ${name}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(violations).toEqual([]);
});
