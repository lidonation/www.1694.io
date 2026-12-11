export function noteLeaveMessage(edit: boolean, saved: boolean) {
  if (!saved) return 'leaveLost';
  return edit ? 'editLeaveSaved' : 'leaveSaved';
}
export function noteSessionMessage(edit: boolean, saved: boolean) {
  if (!saved) return 'sessionLost';
  return edit ? 'editSession' : 'session';
}
