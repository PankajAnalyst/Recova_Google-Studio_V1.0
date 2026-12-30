import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { isDevPersonaKey, type DevPersonaKey } from '../shared/dev-auth';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

/**
 * Compile-time + env-flag gate: statically false (tree-shaken) in production builds.
 */
export const IS_LOCAL_DEV_AUTH = Boolean(
  import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_AUTH === 'true',
);

// In-memory only (never persisted to localStorage / sessionStorage)
let activeDevPersona: DevPersonaKey | null = null;
const devAuthListeners = new Set<(persona: DevPersonaKey | null) => void>();

function emitDevAuth() {
  for (const listener of devAuthListeners) {
    listener(activeDevPersona);
  }
}

export function getActiveDevPersona(): DevPersonaKey | null {
  return IS_LOCAL_DEV_AUTH ? activeDevPersona : null;
}

export function onDevAuthChange(listener: (persona: DevPersonaKey | null) => void): () => void {
  devAuthListeners.add(listener);
  return () => {
    devAuthListeners.delete(listener);
  };
}

export function signInAsDevPersona(personaKey: DevPersonaKey): void {
  if (!IS_LOCAL_DEV_AUTH || !isDevPersonaKey(personaKey)) return;
  activeDevPersona = personaKey;
  emitDevAuth();
}

export const signInWithGoogle = () => {
  if (activeDevPersona !== null) {
    activeDevPersona = null;
    emitDevAuth();
  }
  return signInWithPopup(auth, googleAuthProvider);
};

export const logOut = async () => {
  if (activeDevPersona !== null) {
    activeDevPersona = null;
    emitDevAuth();
  }
  if (auth.currentUser) {
    await signOut(auth);
  }
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (IS_LOCAL_DEV_AUTH && activeDevPersona) {
    headers.set('Authorization', `Bearer dev:${activeDevPersona}`);
    return fetch(input, { ...init, headers });
  }

  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
