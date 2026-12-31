import { initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const isStandaloneFile =
  typeof window !== 'undefined' && window.location.protocol === 'file:';

export const isElectronDesktop =
  typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

export const isLocalOnlyMode = isStandaloneFile || isElectronDesktop;

let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (!isLocalOnlyMode) {
  const app = initializeApp(firebaseConfig);

  try {
    firestoreInstance = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      firestoreInstance = initializeFirestore(
        app,
        { experimentalAutoDetectLongPolling: true },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }

  authInstance = getAuth(app);
  googleProviderInstance = new GoogleAuthProvider();
}

export const db: Firestore | null = firestoreInstance;
export const auth: Auth | null = authInstance;
export const googleProvider: GoogleAuthProvider | null = googleProviderInstance;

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
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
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

export async function signInWithGoogle(): Promise<void> {
  if (isLocalOnlyMode || !auth || !googleProvider) {
    throw new Error('Cloud Sync is unavailable in Local-Only Mode.');
  }
  await signInWithPopup(auth, googleProvider);
}

export async function signOutUser(): Promise<void> {
  if (isLocalOnlyMode || !auth) return;
  await signOut(auth);
}

async function testConnection(): Promise<void> {
  if (isLocalOnlyMode || !db) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore server unreachable (offline or blocked transport); running in local cache mode.');
    }
  }
}

if (!isLocalOnlyMode) {
  void testConnection();
}
