export const PATHS = {
  error: '/error',
  drepList: '/dreps/list',
  notes: '/dreps/notes',
  drepProfile: (drepId: string) => `/dreps/${encodeURIComponent(drepId)}`,
  drepProfileSettings: (drepId: string) =>
    `/dreps/${encodeURIComponent(drepId)}/settings`,
  registerDrep: '/dreps/register',
  claimDrepProfile: (drepId: string) =>
    `/dreps/workflow/profile/new?drep=${encodeURIComponent(drepId)}`,
  editDrepProfile: '/dreps/workflow/profile/update/step1',
  editDrepProfileFor: (drepId: string) =>
    `/dreps/workflow/profile/update/step1?drep=${encodeURIComponent(drepId)}`,
  reviewDrepProfileFor: (drepId: string) =>
    `/dreps/workflow/profile/update/step4?drep=${encodeURIComponent(drepId)}`,
  profileOperationResult: '/dreps/workflow/profile/success',
  newNote: '/dreps/workflow/notes/new',
  editNote: (noteId: number) => `/dreps/workflow/notes/${noteId}/update`,
  mbosGroup: (slug: string) =>
    `/cardano-mbos-groups/${encodeURIComponent(slug)}`,
};
