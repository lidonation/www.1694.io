import { votesPage } from './votes.ts';

export function recoveryPage(state, page = 1) {
  const data = votesPage(page);
  data.updatedAt = new Date().toISOString();
  if (state === 'empty' || state === 'matches') {
    data.data = [];
    data.totalItems = 0;
    data.totalPages = 0;
  }
  if (state === 'pageEnd') data.data = [];
  if (['stale', 'refreshing', 'refreshFailed'].includes(state)) {
    data.updatedAt = '2020-01-01T00:00:00Z';
    data.epoch = 598;
  }
  if (state === 'reference')
    data.data.forEach((row) => {
      row.proposal.title = null;
    });
  if (state === 'tally')
    data.data.forEach((row) => {
      row.tallies.forEach((tally) => {
        tally.yesPercentage = null;
        tally.noPercentage = null;
      });
    });
  if (state === 'summary') {
    data.totals = null;
    data.totalsReason = 'registration_unavailable';
  }
  if (state === 'zero') {
    data.totals = {
      yes: 0,
      no: 0,
      abstain: 0,
      didNotVote: 0,
      votes: 0,
      actions: 0,
    };
    data.totalsReason = 'no_closed_actions';
  }
  if (state === 'unknown')
    data.data.forEach((row) => {
      row.vote = 'Did not vote';
      row.status = 'unknown';
      row.rationale = null;
      row.time_voted = null;
    });
  if (state === 'rationaleMissing')
    data.data.forEach((row) => {
      row.rationale = null;
    });
  return data;
}
