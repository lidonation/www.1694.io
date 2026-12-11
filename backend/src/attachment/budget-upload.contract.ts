/** No production provider until #343/#390 real session/RustFS/browser acceptance. */
export const BUDGET_UPLOAD_RELEASE = Symbol('BUDGET_UPLOAD_RELEASE');
export interface BudgetUploadTarget {
  source: string;
  proposalId: string;
}
export interface VerifiedBudgetComment extends BudgetUploadTarget {
  externalId: string;
  parentId: string | null;
  content: string;
}
