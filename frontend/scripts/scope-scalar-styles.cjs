/**
 * Keeps Scalar's stylesheet to the API reference (#905). It runs on that file
 * only, for every bundler, because `postcss.config.js` lists it.
 *
 * - Variables Scalar sets on the page root move to its own element. Some have
 *   the names of Tailwind's, so they would change the rest of the site.
 * - No rule reaches into `[data-site-panel]`: our own parts inside the
 *   reference keep the site's styles.
 */
const outsidePanels = ':where(:not([data-site-panel], [data-site-panel] *))';

/** Where the last compound's pseudo-element starts, or the selector's end. */
function subjectEnd(selector) {
  let depth = 0;
  let end = selector.length;
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i];
    if (char === '\\') i += 1;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (depth > 0) continue;
    else if (/[\s>+~]/.test(char)) end = selector.length;
    else if (
      end === selector.length &&
      /^:(:|before\b|after\b)/.test(selector.slice(i))
    )
      end = i;
  }
  return end;
}

function scopeSelector(selector) {
  if (/^(:root|:host)$/.test(selector)) return '.scalar-app';
  // Attributes that Scalar sets on the root while one of its dialogs opens.
  if (/^:root/.test(selector)) return selector;
  const end = subjectEnd(selector);
  return selector.slice(0, end) + outsidePanels + selector.slice(end);
}

const plugin = () => ({
  postcssPlugin: 'scope-scalar-styles',
  Once(root) {
    if (!/[\\/]@scalar[\\/]/.test(root.source?.input.file ?? '')) return;
    root.walkRules((rule) => {
      for (let node = rule.parent; node; node = node.parent) {
        if (node.type === 'rule') return;
        if (node.type === 'atrule' && /keyframes$/.test(node.name)) return;
        // Defaults for old browsers, the same as in our own stylesheet.
        if (node.type === 'atrule' && node.params === 'properties') return;
      }
      if (rule.selectors.includes('body.scalar-app')) rule.remove();
      else rule.selectors = [...new Set(rule.selectors.map(scopeSelector))];
    });
  },
});
plugin.postcss = true;

module.exports = plugin;
