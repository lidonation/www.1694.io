/** The server's answer to a reader with no session (spec 09, section 14.1). */
export const signedOutEligibility = {
  canComment: false,
  canRespond: false,
  canChange: false,
  canWithdraw: false,
  reason: 'signed_out',
  reasonText: null,
  drepId: null,
  drepName: null,
  votingPowerAda: null,
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: null,
  signing: null,
} as const;

/** Per-reader reads a proposal page makes in the browser, for a signed-out reader with no comments. */
export function stubSignedOutProposalReads() {
  cy.intercept(
    'GET',
    '**/actions-proposals/*/eligibility',
    signedOutEligibility,
  );
  cy.intercept('GET', '**/actions-proposals/*/comments', {
    data: [],
    meta: { pagination: { total: 0 } },
  });
}
