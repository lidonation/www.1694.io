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

// Give each source file its own test budget: parsing the entire growing tree in
// one test can exceed Vitest's default timeout on a busy CI runner.
// Chart axes, the preference example and accessible names need text, not markup.
const moneyText = new Set([
  'src/components/charts/chartGeometry.ts',
  'src/components/preferences/usePreferenceSections.tsx',
  'src/components/budget/BudgetBar.tsx',
  'src/components/budget/figureValues.ts',
  // An input's unit and a proposal title's own ada sign.
  'src/components/molecules/voting-power-calculator.tsx',
  'src/components/proposals/ProposalPage.tsx',
]);

const sourceFiles = [...files('src/components'), ...files('src/app')].filter(
  (file) => /\.tsx?$/.test(file),
);

test.each(sourceFiles)(
  '%s never pins a formatting locale, calls legacy helpers or draws money without Money',
  (file) => {
    const violations: string[] = [];
    const text = fs.readFileSync(file, 'utf8');
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node: ts.Node) {
      if (
        !file.includes('/dev/') &&
        !moneyText.has(file) &&
        ((ts.isTemplateExpression(node) &&
          /₳|\} (ADA|USDM)\b/.test(node.getText(source))) ||
          (ts.isJsxText(node) && /^\s*(₳|ADA|USDM)\s*$/.test(node.text)))
      )
        violations.push(`${file}: use <Money> for ${node.getText(source)}`);
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const name = node.expression.getText(source);
        const args = node.arguments ?? [];
        if (name === 'adaValue' && !moneyText.has(file))
          violations.push(`${file}: use <Money> instead of adaValue`);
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
    expect(violations).toEqual([]);
  },
);
