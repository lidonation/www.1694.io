import type { Access, PayloadRequest } from 'payload';

export const roles = ['editor', 'publisher', 'operator'] as const;
export type Role = (typeof roles)[number];

export function staffRole(user: PayloadRequest['user']): Role | undefined {
  if (user?.collection !== 'staff' || !('role' in user)) return undefined;
  return roles.find((role) => role === user.role);
}

export function allow(...granted: Role[]): Access {
  return ({ req }) => {
    const role = staffRole(req.user);
    return role !== undefined && granted.includes(role);
  };
}

export const deny = () => false;
export const accountProvisioning = Symbol('trusted account maintenance');
