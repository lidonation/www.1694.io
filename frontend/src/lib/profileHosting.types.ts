export type PreparedProfileFile = Readonly<{
  text: string;
  hash: string;
}>;
export type ProfileSigningAnchor = PreparedProfileFile & {
  url: string;
  drepId: string;
  network: number;
};
export type HostingPhase =
  | 'idle'
  | 'preparing'
  | 'uploading-image'
  | 'uploading-file'
  | 'prepared'
  | 'checking'
  | 'matched'
  | 'mismatch'
  | 'unreachable'
  | 'not-allowed'
  | 'image-error'
  | 'file-error'
  | 'session';
