export {};

function luminance(value: string) {
  const [r, g, b] = (value.match(/[\d.]+/g) ?? [])
    .slice(0, 3)
    .map(Number)
    .map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`tallies at ${width}px in ${theme} fill, reflow and remain legible`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
      cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
      cy.visit('/en/dev/tallies');
      cy.get(`section[aria-label="${theme}"]`).within(() => {
        cy.get('[data-tally-case]')
          .should('have.length', 18)
          .each(($card) => {
            const card = $card[0];
            const style = getComputedStyle(card);
            card.querySelectorAll('p, li > span').forEach((text) => {
              const color = getComputedStyle(text).color;
              const l = [
                luminance(color),
                luminance(style.backgroundColor),
              ].sort((a, b) => b - a);
              expect(
                (l[0] + 0.05) / (l[1] + 0.05),
                text.textContent!,
              ).to.be.at.least(4.5);
            });
            const li = card.querySelector('li')!;
            const body = li.firstElementChild!.getBoundingClientRect();
            const sentence = li.querySelector('p')!.getBoundingClientRect();
            if (width >= 768)
              expect(Math.abs(body.top - sentence.top)).to.be.lessThan(1);
            else expect(sentence.top).to.be.at.least(body.bottom);
            const bar = card.querySelector<HTMLElement>('[data-tally-bar]');
            if (!bar) return;
            expect(bar.getAttribute('aria-hidden')).to.equal('true');
            const track = bar.getBoundingClientRect();
            expect(track.right).to.be.at.most(
              card.getBoundingClientRect().right,
            );
            const segments = [
              ...bar.querySelectorAll('[data-tally-segment]'),
            ].map((s) => s.getBoundingClientRect());
            const gap = Math.max(segments.length - 1, 0) * 2;
            expect(
              Math.abs(
                segments.reduce((n, s) => n + s.width, 0) + gap - track.width,
              ),
            ).to.be.lessThan(0.2);
            segments.forEach((s) => expect(s.width).to.be.at.least(3.99));
            segments
              .slice(1)
              .forEach((s, i) =>
                expect(Math.abs(s.left - segments[i].right - 2)).to.be.lessThan(
                  0.1,
                ),
              );
            if (card.dataset.tallyCase === 'committee') {
              const marker = bar
                .querySelector('[data-tally-threshold]')!
                .getBoundingClientRect();
              expect(
                Math.abs(
                  ((marker.left + marker.width / 2 - track.left) /
                    track.width) *
                    100 -
                    66.67,
                ),
              ).to.be.lessThan(0.1);
            }
            if (card.dataset.tallyCase === 'muted') {
              const no = bar.querySelector('[data-tally-segment="no"]')!;
              expect(getComputedStyle(no).borderTopWidth).to.equal('1px');
              expect(getComputedStyle(no).backgroundColor).to.equal(
                'rgba(0, 0, 0, 0)',
              );
            }
          });
        cy.get('[data-tally-case="info"] [data-tally-threshold]').should(
          'not.exist',
        );
        for (const state of ['unavailable', 'both-unavailable', 'bootstrap'])
          cy.get(`[data-tally-case="${state}"] [data-tally-bar]`).should(
            'not.exist',
          );
        cy.screenshot(`tallies-${width}-${theme}`, { capture: 'viewport' });
      });
    });
  }
}
