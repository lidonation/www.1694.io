export function notePublicationNotification(createdAt: number, drepId: string) {
  return {
    title: 'New Note',
    message: `The [DRep](/dreps/${drepId}) you have delegated to has created a new note. Check it out [here](/dreps/${drepId}?start=${createdAt - 5 * 24 * 60 * 60 * 1000}&end=${createdAt})`,
    type: 'info' as const,
  };
}
