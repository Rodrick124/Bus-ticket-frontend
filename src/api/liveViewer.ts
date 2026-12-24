// Who is signed in. The backend answers some lists differently for each role.
import type { PublicUser } from '../types/api.ts';

let viewer: Pick<PublicUser, 'id' | 'role'> | null = null;

export const currentViewer = () => viewer;

export function setViewer(user: Pick<PublicUser, 'id' | 'role'> | null) {
  viewer = user && { id: user.id, role: user.role };
}
