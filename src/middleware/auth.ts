import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DEV_PERSONAS_BY_KEY, isDevPersonaKey } from '../shared/dev-auth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function isLocalDevAuthAllowed(req: Request): boolean {
  // Fail-closed: NEVER allow dev auth in production or inside Cloud Run / AI Studio hosting
  if (process.env['NODE_ENV'] === 'production') return false;
  if (process.env['ENABLE_DEV_AUTH'] !== 'true') return false;
  if (process.env['K_SERVICE'] || process.env['K_REVISION']) return false;

  // Enforce loopback Host header (strip port safely)
  const rawHost = (req.headers.host || '').trim().toLowerCase();
  const hostname = rawHost.startsWith('[')
    ? rawHost.slice(0, rawHost.indexOf(']') + 1)
    : rawHost.split(':')[0];
  if (!LOOPBACK_HOSTS.has(hostname)) return false;

  // Enforce loopback socket remote address
  const remoteIp = req.socket?.remoteAddress || '';
  if (!LOOPBACK_IPS.has(remoteIp)) return false;

  return true;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token.' });
    return;
  }

  // Strictly gated local-only dev persona token
  if (token.startsWith('dev:')) {
    if (!isLocalDevAuthAllowed(req)) {
      res.status(401).json({ error: 'Unauthorized: Local dev auth is disabled.' });
      return;
    }
    const personaKey = token.slice('dev:'.length).trim();
    if (!isDevPersonaKey(personaKey)) {
      res.status(401).json({ error: 'Unauthorized: Unknown local dev persona.' });
      return;
    }
    const persona = DEV_PERSONAS_BY_KEY[personaKey];
    req.user = {
      uid: persona.uid,
      email: persona.email,
      name: persona.fullName,
    } as unknown as DecodedIdToken;
    next();
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Session expired or invalid.' });
  }
};
