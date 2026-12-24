/** @vitest-environment node */
import { test, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const src = path.resolve(__dirname, '../..');

test('next/font owns each face at 400/600 with swap and no system face before the ada fallback', () => {
  const loaded = [];
  for (const file of ['base.ts', 'ja.tsx', 'zh.tsx']) {
    const source = fs.readFileSync(
      path.join(src, 'assets/fonts', file),
      'utf8',
    );
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    expect(source).toContain("from 'next/font/google'");
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const name = node.expression.text;
        const options = node.arguments[0];
        if (options && ts.isObjectLiteralExpression(options)) {
          const values = Object.fromEntries(
            options.properties.map((prop) => [
              prop.name.getText(ast),
              prop.initializer.getText(ast),
            ]),
          );
          expect(values.weight.replace(/\s/g, '')).toBe("['400','600']");
          expect(values.display).toBe("'swap'");
          expect(values.adjustFontFallback).toBe('false');
          if (file !== 'base.ts' || name === 'Noto_Sans')
            expect(values.preload).toBe('false');
          loaded.push(name);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  expect(loaded.sort()).toEqual(
    [
      'Source_Serif_4',
      'Source_Sans_3',
      'Source_Code_Pro',
      'Noto_Sans',
      'Noto_Serif_JP',
      'Noto_Sans_JP',
      'Noto_Serif_SC',
      'Noto_Sans_SC',
    ].sort(),
  );
});

test('the frontend contains neither Poppins nor runtime Google font requests or old type utilities', () => {
  const scan = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'tests') continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) scan(file);
      else if (/\.(css|scss|[jt]sx?)$/.test(file)) {
        expect({
          file: path.relative(src, file),
          bad: /poppins|fonts\.googleapis\.com|fonts\.gstatic\.com|\btype-(?:display|heading-\d)\b/i.test(
            fs.readFileSync(file, 'utf8'),
          ),
        }).toEqual({ file: path.relative(src, file), bad: false });
      }
    }
  };
  scan(src);
});
