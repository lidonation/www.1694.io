export const feedbackMailVersion = 'feedback-en-v2';

export const feedbackVerificationMail = (verify: string, stop: string) => ({
  subject: 'Confirm feedback updates from 1694.io',
  text: `Confirm that you want email updates about feedback submitted to 1694.io. This single-use link expires in 24 hours:\n${verify}\n\nIf you did not request updates, ignore this email or stop updates here:\n${stop}\n`,
});

export const feedbackStatusMail = (
  action: 'close' | 'reopen',
  iid: number,
  publicUrl: string | null,
  stop: string,
) => ({
  subject: 'An update on your 1694.io feedback',
  text: `Your report number ${iid} was ${action === 'close' ? 'closed. Closure does not mean a fix or feature was shipped' : 'reopened'}.\n\n${publicUrl ? `View the public issue:\n${publicUrl}\n\n` : ''}Stop email updates:\n${stop}\n`,
});
