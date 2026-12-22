import { formattedView } from '../support/markdownEditor';
import { stubProposalShell } from '../support/proposalLocales';
import en from '../../messages/en.json';
const base = '/en/dev/weblate/proposals';
const p = en.pollResponse;
for (const width of [375, 1280]) {
  describe(`proposal Weblate contexts at ${width}px`, () => {
    beforeEach(() => {
      cy.viewport(width, 1000);
      stubProposalShell();
    });
    for (const surface of [
      'frame',
      'cards',
      'summary',
      'figures',
      'mandate',
      'onchain',
      'detail',
      'decision',
      'comments',
    ]) {
      it(`captures ${surface}`, () => {
        cy.weblateVisit(`${base}?surface=${surface}`);
        cy.get(`[data-proposal-capture="${surface}"]`).should('be.visible');
        if (surface === 'figures')
          cy.contains('button', en.cycleFigures.show).then((button) => {
            if (button.attr('aria-expanded') === 'false')
              cy.wrap(button).click();
          });
        cy.weblate(`proposals-${surface}`);
        if (surface === 'comments') {
          formattedView().type('Maoni_日本語 **source**');
          cy.contains('button', en.proposalComments.preview).click();
          cy.weblate('proposals-comments-preview');
        }
      });
    }
    for (const operation of ['new', 'change', 'withdraw'])
      for (const outcome of [
        'success',
        'not-published',
        'declined',
        'ended',
        'closed',
        'uncertain',
        'pending',
      ]) {
        it(`captures ${operation} ${outcome}`, () => {
          cy.weblateVisit(
            `${base}?surface=poll&operation=${operation}&outcome=${outcome}`,
          );
          if (operation === 'change')
            cy.contains('button', p.changeButton).click();
          if (operation === 'withdraw')
            cy.contains('button', p.withdrawButton).click();
          else {
            cy.contains('label', operation === 'new' ? p.yes : p.no).click();
            cy.contains(
              'button',
              operation === 'new' ? p.reviewButton : p.changeReviewButton,
            ).click();
          }
          cy.get('[role="dialog"]').should('be.visible');
          if (outcome === 'success')
            cy.weblate(`proposals-poll-${operation}-review`);
          let publish = p.publishButton;
          if (operation === 'change') publish = p.changePublish;
          if (operation === 'withdraw') publish = p.withdrawConfirm;
          cy.contains('[role="dialog"] button', publish).click();
          let heading: string;
          if (outcome === 'pending')
            heading = operation === 'withdraw' ? p.withdrawing : p.publishing;
          else if (outcome === 'success') {
            heading = p.published;
            if (operation === 'change') heading = p.changePublished;
            if (operation === 'withdraw') heading = p.withdrawn;
          } else if (outcome === 'not-published' || outcome === 'uncertain') {
            heading = p['not-published'];
            if (operation === 'change') heading = p.changeRefused;
            if (operation === 'withdraw') heading = p.withdrawRefused;
          } else heading = p[outcome as 'declined' | 'ended' | 'closed'];
          cy.get('[role="dialog"] h2').should('have.text', heading);
          cy.weblate(`proposals-poll-${operation}-${outcome}`);
        });
      }
  });
}
