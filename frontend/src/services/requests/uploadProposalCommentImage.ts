import { uploadComposerImage } from './uploadComposerImage';
export const uploadProposalCommentImage = (
  proposalId: string,
  file: File,
  signal: AbortSignal,
) =>
  uploadComposerImage(
    `/actions-proposals/${encodeURIComponent(proposalId)}/comments/images`,
    file,
    signal,
    false,
  );
