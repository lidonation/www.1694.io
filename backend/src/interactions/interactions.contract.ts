import type { ResponseIdentity } from './response-identity';
import type { UploadReceipt } from '../attachment/upload-contract';

/** Markdown stays source; rendering is #344. Upload ties follow #343. */
export interface ResponseSource {
  identity?: ResponseIdentity;
  id: number;
  parentId: number;
  parentEntity: 'note' | 'comment';
  voter: string;
  content: string;
  createdAt: Date;
  attachments: number[];
  uploads: UploadReceipt[];
  reactions: unknown[];
  comments: ResponseSource[];
}

/** Paging counts top-level responses; total includes every live descendant. */
export interface ResponsePage {
  comments: ResponseSource[];
  total: number;
  nextOffset: number | null;
}
export interface ResponsePaging {
  offset: number;
  limit: number;
}
