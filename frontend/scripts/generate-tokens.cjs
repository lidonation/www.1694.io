const fs = require('node:fs');
const path = require('node:path');

const tokenPath = path.resolve(
  __dirname,
  '../../docs/specs/ui-ux/assets/tokens.json',
);
const outputPath = path.resolve(__dirname, '../src/assets/styles/tokens.css');

function generateTokens(tokens) {
  const modes = { light: [], dark: [] };
  const theme = [];
  for (const [role, token] of Object.entries(tokens.color)) {
    const values = token.$extensions?.['io.1694.mode'];
    const opacity = token.$extensions?.['io.1694.opacity'];
    if (
      opacity !== undefined &&
      (!Number.isFinite(opacity) || opacity < 0 || opacity > 1)
    ) {
      throw new Error(`${role}: invalid opacity`);
    }
    for (const mode of Object.keys(modes)) {
      if (!/^#[\da-f]{6}$/i.test(values?.[mode])) {
        throw new Error(`${role}: missing or invalid ${mode} color`);
      }
      const value =
        opacity === undefined
          ? values[mode].toLowerCase()
          : `color-mix(in srgb, ${values[mode].toLowerCase()} ${Number((opacity * 100).toFixed(8))}%, transparent)`;
      modes[mode].push(`  --${role}: ${value};`);
    }
    theme.push(`  --color-${role}: var(--${role});`);
  }
  for (const [name, reference] of Object.entries(tokens.legacyColor)) {
    const role = /^\{color\.([\w-]+)\}$/.exec(reference)?.[1];
    if (!Object.hasOwn(tokens.color, role)) {
      throw new Error(`${name}: unknown color reference ${reference}`);
    }
    theme.push(`  --color-${name}: var(--${role});`);
  }
  for (const [group, prefix] of [
    ['space', 'spacing-space'],
    ['radius', 'radius'],
    ['breakpoint', 'breakpoint'],
    ['layout', 'container'],
  ]) {
    for (const [name, token] of Object.entries(tokens[group])) {
      if (!/^\d+(\.\d+)?px$/.test(token.$value)) {
        throw new Error(`${group}.${name}: expected a pixel dimension`);
      }
      // Match Tailwind's rem breakpoints so responsive variants sort together.
      const value =
        group === 'breakpoint'
          ? `${parseFloat(token.$value) / 16}rem`
          : token.$value;
      const key =
        group === 'layout' && name === 'content-max' ? 'content' : name;
      theme.push(`  --${prefix}-${key}: ${value};`);
    }
  }
  return [
    '/* Generated from docs/specs/ui-ux/assets/tokens.json. Do not edit. */',
    ':root,',
    "[data-theme='light'] {",
    ...modes.light,
    '}',
    '',
    "[data-theme='dark'] {",
    ...modes.dark,
    '}',
    '',
    '@theme inline static {',
    ...theme,
    '}',
    '',
  ].join('\n');
}

if (require.main === module) {
  const css = generateTokens(JSON.parse(fs.readFileSync(tokenPath, 'utf8')));
  if (process.argv.includes('--check')) {
    if (
      !fs.existsSync(outputPath) ||
      fs.readFileSync(outputPath, 'utf8') !== css
    ) {
      console.error(
        'Token CSS is stale. Run node scripts/generate-tokens.cjs from frontend.',
      );
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(outputPath, css);
  }
}

module.exports = { generateTokens };
