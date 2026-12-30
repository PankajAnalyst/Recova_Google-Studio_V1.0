import type { RolePreset } from './rbac.ts';

export type DevPersonaKey = 'admin' | 'recruiter' | 'commercial' | 'viewer';

export interface DevPersona {
  key: DevPersonaKey;
  uid: string;
  email: string;
  fullName: string;
  role: RolePreset;
  shortLabel: string;
  description: string;
}

/**
 * Fixed local-only test personas for Antigravity IDE / localhost QA.
 * These are NEVER accepted outside local dev mode with ENABLE_DEV_AUTH=true.
 */
export const DEV_PERSONAS: readonly DevPersona[] = [
  {
    key: 'admin',
    uid: 'dev-local-admin',
    email: 'admin@local.recova.test',
    fullName: 'Dev Admin',
    role: 'admin',
    shortLabel: 'Admin',
    description: 'Full access, all records, Admin Panel & Commercial',
  },
  {
    key: 'recruiter',
    uid: 'dev-local-recruiter',
    email: 'recruiter@local.recova.test',
    fullName: 'Dev Recruiter (Priya)',
    role: 'recruiter',
    shortLabel: 'Recruiter',
    description: 'Own-scope pipeline (20 seeded entries across 9 stages)',
  },
  {
    key: 'commercial',
    uid: 'dev-local-commercial',
    email: 'commercial@local.recova.test',
    fullName: 'Dev Commercial Manager',
    role: 'commercial',
    shortLabel: 'Commercial',
    description: 'Rate Cards MDB, IT Deployments & read-only Joined',
  },
  {
    key: 'viewer',
    uid: 'dev-local-viewer',
    email: 'viewer@local.recova.test',
    fullName: 'Dev Viewer',
    role: 'viewer',
    shortLabel: 'Viewer',
    description: 'Read-only inspection with edit/upload/delete hidden',
  },
] as const;

export const DEV_PERSONAS_BY_KEY: Record<DevPersonaKey, DevPersona> = {
  admin: DEV_PERSONAS[0],
  recruiter: DEV_PERSONAS[1],
  commercial: DEV_PERSONAS[2],
  viewer: DEV_PERSONAS[3],
};

export function isDevPersonaKey(raw: string): raw is DevPersonaKey {
  return Object.prototype.hasOwnProperty.call(DEV_PERSONAS_BY_KEY, raw);
}

/**
 * Extra seeded owner account used to verify cross-recruiter duplicate alerts
 * and strict "own" vs "all" visibility isolation.
 */
export const DEV_PEER_RECRUITER = {
  uid: 'dev-local-peer-recruiter',
  email: 'peer.recruiter@local.recova.test',
  fullName: 'Peer Recruiter (Rohan)',
  role: 'recruiter' as RolePreset,
};
