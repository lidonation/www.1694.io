const fs = require('node:fs');
const path = require('node:path');
const prettier = require('prettier');

const tokenPath = path.resolve(
  __dirname,
  '../../docs/specs/ui-ux/assets/tokens.json',
);
const outputPath = path.resolve(
  __dirname,
  '../src/assets/styles/typography.css',
);
const fontVariables = {
  'Source Serif 4': '--font-source-serif',
  'Source Sans 3': '--font-source-sans',
  'Source Code Pro': '--font-source-code',
  'Noto Sans': '--font-noto-sans',
  'Noto Serif JP': '--font-noto-serif-jp',
  'Noto Sans JP': '--font-noto-sans-jp',
  'Noto Serif SC': '--font-noto-serif-sc',
  'Noto Sans SC': '--font-noto-sans-sc',
};

function dimension(value) {
  if (!/^\d+(\.\d+)?px$/.test(value) || parseFloat(value) <= 0) {
    throw new Error(`Expected a positive pixel dimension, got ${value}`);
  }
  return parseFloat(value);
}

function fontStack(names) {
  return names
    .map((name) => {
      // LocaleFonts sets these late or, if it fails, never. An unset variable
      // without a fallback would invalidate the whole stack.
      if (/ (JP|SC)$/.test(name))
        return `var(${fontVariables[name]}, '${name}')`;
      if (fontVariables[name]) return `var(${fontVariables[name]})`;
      if (['serif', 'sans-serif', 'monospace'].includes(name)) return name;
      throw new Error(`Unknown font family ${name}`);
    })
    .join(', ');
}

async function generateTypography(tokens) {
  const css = [
    '/* Generated from docs/specs/ui-ux/assets/tokens.json. Do not edit. */',
    ':root {',
  ];
  for (const [family, token] of Object.entries(tokens.font.family)) {
    css.push(
      `  --font-family-${family}: ${fontStack(token.$value.filter((name) => !/ (JP|SC)$/.test(name)))};`,
    );
  }
  css.push('}', '');
  for (const [locale, suffix] of [
    ['ja', 'JP'],
    ['zh', 'SC'],
  ]) {
    css.push(`:root:lang(${locale}) {`);
    for (const family of ['serif', 'sans', 'mono']) {
      const names = tokens.font.family[family].$value.filter(
        (name) => !/ (JP|SC)$/.test(name),
      );
      const cjk = `Noto ${family === 'serif' ? 'Serif' : 'Sans'} ${suffix}`;
      // Keep Latin identifiers monospaced, with the locale face for CJK glyphs.
      if (family === 'mono') names.splice(1, 0, cjk);
      else names.unshift(cjk);
      css.push(`  --font-family-${family}: ${fontStack(names)};`);
    }
    css.push('}', '');
  }
  css.push(
    '@theme inline {',
    ...['sans', 'serif', 'mono'].map(
      (family) => `  --font-${family}: var(--font-family-${family});`,
    ),
    '  --font-primary: var(--font-family-sans);',
    '}',
    '',
    '@layer base {',
    '  html { font-size-adjust: from-font; }',
    '  body:lang(ja), body:lang(zh) { line-height: 1.7; }',
    '  table { font-variant-numeric: tabular-nums; }',
    '}',
    '',
  );
  for (const [name, token] of Object.entries(tokens.type)) {
    if (!/^[a-z][a-z\d-]*$/.test(name) || /^(display|heading-\d)$/.test(name))
      throw new Error(`Invalid type role ${name}`);
    const desktop = token.$value;
    const mobile = token.$extensions?.['io.1694.mobile'];
    const family = /^\{font\.family\.(\w+)\}$/.exec(desktop.fontFamily)?.[1];
    if (!Object.hasOwn(tokens.font.family, family))
      throw new Error(`${name}: invalid font reference`);
    if (![400, 600].includes(desktop.fontWeight))
      throw new Error(`${name}: unsupported weight`);
    const size = dimension(mobile?.fontSize);
    const line = dimension(mobile?.lineHeight);
    const desktopSize = dimension(desktop.fontSize);
    const desktopLine = dimension(desktop.lineHeight);
    css.push(
      `@utility type-${name} {`,
      `  font-family: var(--font-family-${family});`,
      `  font-size: ${size / 16}rem;`,
      `  line-height: ${line / size};`,
      `  font-weight: ${desktop.fontWeight};`,
    );
    if (family === 'mono') css.push('  font-variant-numeric: tabular-nums;');
    if (size !== desktopSize || line !== desktopLine) {
      css.push(
        `  @media (min-width: ${dimension(tokens.breakpoint.tablet.$value) / 16}rem) {`,
        `    font-size: ${desktopSize / 16}rem;`,
        `    line-height: ${desktopLine / desktopSize};`,
        '  }',
      );
    }
    if (name === 'body' || name.startsWith('body-'))
      css.push(
        '  &:where(:lang(ja), :lang(zh)) {',
        '    line-height: 1.7;',
        '  }',
      );
    css.push('}', '');
  }
  return prettier.format(css.join('\n'), {
    filepath: outputPath,
    ...(await prettier.resolveConfig(outputPath)),
  });
}

async function main() {
  const css = await generateTypography(
    JSON.parse(fs.readFileSync(tokenPath, 'utf8')),
  );
  if (process.argv.includes('--check')) {
    if (
      !fs.existsSync(outputPath) ||
      fs.readFileSync(outputPath, 'utf8') !== css
    ) {
      console.error(
        'Typography CSS is stale. Run node scripts/generate-typography.cjs from frontend.',
      );
      process.exitCode = 1;
    }
  } else fs.writeFileSync(outputPath, css);
}

if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

module.exports = { generateTypography };
