import { renderMarkdown } from '@/lib/renderMarkdown';

const parse = (source) => {
  const root = document.createElement('div');
  root.innerHTML = renderMarkdown(source);
  return root;
};

describe('Markdown display', () => {
  it.each([
    '<script>window.example = true</script><p>Text</p>',
    '<img src="x" onerror="window.example = true"><p style="display:none" onclick="example()">Text</p>',
    '[link](javascript:example()) [link](data:text/html,example)',
    '<a href="java&#x09;script:example()">link</a>',
    '<iframe src="https://example.org"></iframe><object data="x"></object><embed src="x"><form><input></form><style>p{display:none}</style>',
    '<svg><a xlink:href="javascript:example()">link</a></svg><math><mtext>Text</mtext></math>',
  ])('keeps only display content: %s', (source) => {
    const root = parse(source);
    expect(
      root.querySelector('script,iframe,object,embed,form,style,svg,math'),
    ).toBeNull();
    for (const node of root.querySelectorAll('*')) {
      for (const attr of node.attributes) {
        expect(attr.name).not.toMatch(/^on|^style$/i);
        expect(attr.value.replace(/[\s\u0000-\u001f]/g, '')).not.toMatch(
          /^(javascript|data):/i,
        );
      }
    }
  });

  it('retains ordinary Markdown and remote images', () => {
    const root = parse(
      '# Heading\n\nA **bold** and *emphasised* [link](https://example.org).\n\n- One\n- Two\n\n`inline`\n\n```js\nconst n = 1;\n```\n\n![Picture](https://example.org/picture.png)',
    );
    expect(root.querySelector('h1')).toHaveTextContent('Heading');
    expect(root.querySelector('strong')).toHaveTextContent('bold');
    expect(root.querySelector('em')).toHaveTextContent('emphasised');
    expect(root.querySelector('a')).toHaveAttribute(
      'href',
      'https://example.org',
    );
    expect(root.querySelectorAll('li')).toHaveLength(2);
    expect(root.querySelector('pre code')).toHaveClass('language-js');
    expect(root.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.org/picture.png',
    );
  });
});
