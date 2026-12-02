import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export let db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function isConfiguredDatabaseMissing(): Promise<boolean> {
  const configuredDbId = firebaseConfig.firestoreDatabaseId;
  if (!configuredDbId || configuredDbId === '(default)') {
    return false;
  }
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(
      configuredDbId
    )}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(url);
    if (res.status === 404) {
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      const msg = body?.error?.message ?? '';
      if (msg.includes('does not exist')) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

let readyDbPromise: Promise<Firestore> | null = null;

async function resolveActiveDb(): Promise<Firestore> {
  const missingConfigured = await isConfiguredDatabaseMissing();
  let candidateDb: Firestore = missingConfigured
    ? getFirestore(app)
    : db;

  try {
    await getDocFromServer(doc(candidateDb, 'test', 'connection'));
    db = candidateDb;
    return candidateDb;
  } catch (error) {
    const isOffline =
      error instanceof Error && error.message.includes('the client is offline');
    if (isOffline && !missingConfigured) {
      try {
        const defaultDb = getFirestore(app);
        await getDocFromServer(doc(defaultDb, 'test', 'connection'));
        db = defaultDb;
        return defaultDb;
      } catch (fallbackErr) {
        if (
          fallbackErr instanceof Error &&
          fallbackErr.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    } else if (isOffline) {
      console.error('Please check your Firebase configuration.');
    }
    db = candidateDb;
    return candidateDb;
  }
}

export function getReadyDb(): Promise<Firestore> {
  if (!readyDbPromise) {
    readyDbPromise = resolveActiveDb();
  }
  return readyDbPromise;
}

export async function testConnection(): Promise<void> {
  await getReadyDb();
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
