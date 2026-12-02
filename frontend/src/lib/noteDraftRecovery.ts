let recovery: { edit: boolean; saved: boolean } | null = null;
export function setNoteDraftRecovery(value: typeof recovery) {
  recovery = value;
}
export function noteDraftRecovery(pathname: string | null) {
  if (!/\/dreps\/workflow\/notes\/(new|[^/]+\/update)\/?$/.test(pathname ?? ''))
    return null;
  return recovery;
}
