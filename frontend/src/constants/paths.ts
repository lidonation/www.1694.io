export const PATHS = {
  error: '/error',
  drepList: '/dreps/list',
  drepProfile: (drepId: string) => `/dreps/${encodeURIComponent(drepId)}`,
  claimDrepProfile: (drepId: string) =>
    `/dreps/workflow/profile/new?drep=${encodeURIComponent(drepId)}`,
  editDrepProfile: '/dreps/workflow/profile/update/step1',
  editDrepProfileFor: (drepId: string) =>
    `/dreps/workflow/profile/update/step1?drep=${encodeURIComponent(drepId)}`,
  newNote: '/dreps/workflow/notes/new',
};
