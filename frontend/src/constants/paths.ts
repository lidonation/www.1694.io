export const PATHS = {
  error: '/error',
  claimDrepProfile: (drepId: string) =>
    `/dreps/workflow/profile/new?drep=${encodeURIComponent(drepId)}`,
  editDrepProfile: '/dreps/workflow/profile/update/step1',
  newNote: '/dreps/workflow/notes/new',
};
