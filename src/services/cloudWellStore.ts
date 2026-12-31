import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { CompletionModel, ComputedCompletionModel } from '../types/completionState';
import { auth, db, handleFirestoreError, isStandaloneFile, OperationType } from './firebase';

export type CustomStandardCategory = 'tubing' | 'casing' | 'hanger' | 'packer' | 'lift';

export interface CloudWellRecord {
  id: string;
  ownerId: string;
  name: string;
  field: string;
  well: string;
  activeLiftType: ComputedCompletionModel['activeLiftType'];
  tdMdFt: number;
  model: CompletionModel;
  updatedAtIso: string;
}

export interface CloudApiStandardRecord {
  id: string;
  ownerId: string;
  category: CustomStandardCategory;
  code: string;
  label: string;
  spec: Record<string, string | number | boolean>;
  updatedAtIso: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function fnv1aHash36(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(7, '0');
}

export function sanitizeDocumentId(raw: string, prefix: string): string {
  const normalized = raw.trim().normalize('NFC');
  const cleaned = normalized
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  const hasNonAscii = /[^\x20-\x7E]/.test(normalized);

  let candidate: string;
  if (cleaned && !hasNonAscii) {
    candidate = `${prefix}_${cleaned}`;
  } else if (normalized) {
    const hash = fnv1aHash36(normalized.toLowerCase());
    candidate = cleaned ? `${prefix}_${cleaned.slice(0, 48)}_${hash}` : `${prefix}_u_${hash}`;
  } else {
    candidate = `${prefix}_${Date.now()}`;
  }
  return VALID_ID_REGEX.test(candidate) ? candidate.slice(0, 128) : `${prefix}_${Date.now()}`;
}

function clampString(val: string | undefined | null, maxLen: number, fallback: string): string {
  const trimmed = String(val ?? '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}

/** Recursively removes `undefined` values and non-finite numbers so Firestore native Map writes never fail. */
function stripUndefinedDeep<T>(value: T): T {
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function ensureUserWorkspaceProfile(): Promise<void> {
  if (isStandaloneFile || !auth || !db) return;
  const user = auth.currentUser;
  if (!user || !user.uid) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampString(user.displayName || user.email?.split('@')[0], 120, 'Completion Engineer');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserWells(
  uid: string,
  onData: (wells: CloudWellRecord[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  if (isStandaloneFile || !db) {
    onData([]);
    return () => {};
  }
  const path = `users/${uid}/wells`;
  const q = query(
    collection(db, 'users', uid, 'wells'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudWellRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            ownerId: String(data.ownerId ?? uid),
            name: String(data.name ?? 'Untitled Well'),
            field: String(data.field ?? ''),
            well: String(data.well ?? ''),
            activeLiftType: (data.activeLiftType ?? 'ESP') as ComputedCompletionModel['activeLiftType'],
            tdMdFt: Number(data.tdMdFt ?? 0),
            model: data.model as CompletionModel,
            updatedAtIso: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onErr && wrapped instanceof Error) onErr(wrapped);
      }
    }
  );
}

export async function saveWellToCloud(
  model: CompletionModel,
  computed: ComputedCompletionModel
): Promise<string> {
  if (isStandaloneFile || !auth || !db) {
    throw new Error('Cloud Sync is unavailable in Offline Standalone Mode.');
  }
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save wells to the cloud.');
  await ensureUserWorkspaceProfile();

  const wellId = sanitizeDocumentId(`${model.header.field}_${model.header.well}`, 'well');
  const path = `users/${user.uid}/wells/${wellId}`;
  const ref = doc(db, 'users', user.uid, 'wells', wellId);

  const name = clampString(
    `${model.header.well || 'Well'} — ${model.header.field || 'Field'} (${computed.activeLiftType})`,
    140,
    'Untitled Well'
  );
  const field = clampString(model.header.field, 80, 'Field');
  const well = clampString(model.header.well, 60, 'Well');
  const tdMdFt = Math.max(0, Math.min(60000, Number(model.header.tdMdFt) || 0));
  const cleanModel = stripUndefinedDeep(model);

  let op: OperationType = OperationType.GET;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      op = OperationType.UPDATE;
      await updateDoc(ref, {
        name,
        field,
        well,
        activeLiftType: computed.activeLiftType,
        tdMdFt,
        model: cleanModel,
        updatedAt: serverTimestamp(),
      });
    } else {
      op = OperationType.CREATE;
      await setDoc(ref, {
        id: wellId,
        ownerId: user.uid,
        name,
        field,
        well,
        activeLiftType: computed.activeLiftType,
        tdMdFt,
        model: cleanModel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return wellId;
  } catch (error) {
    handleFirestoreError(error, op, path);
  }
}

export async function deleteWellFromCloud(wellId: string): Promise<void> {
  if (isStandaloneFile || !auth || !db) return;
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/wells/${wellId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'wells', wellId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserApiStandards(
  uid: string,
  onData: (items: CloudApiStandardRecord[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  if (isStandaloneFile || !db) {
    onData([]);
    return () => {};
  }
  const path = `users/${uid}/standards`;
  const q = query(
    collection(db, 'users', uid, 'standards'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudApiStandardRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            ownerId: String(data.ownerId ?? uid),
            category: (data.category ?? 'tubing') as CustomStandardCategory,
            code: String(data.code ?? ''),
            label: String(data.label ?? ''),
            spec: (data.spec ?? {}) as Record<string, string | number | boolean>,
            updatedAtIso: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onErr && wrapped instanceof Error) onErr(wrapped);
      }
    }
  );
}

export async function saveApiStandardToCloud(input: {
  id?: string;
  category: CustomStandardCategory;
  code: string;
  label: string;
  spec: Record<string, string | number | boolean>;
}): Promise<string> {
  if (isStandaloneFile || !auth || !db) {
    throw new Error('Cloud Sync is unavailable in Offline Standalone Mode.');
  }
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save custom API standards to the cloud.');
  await ensureUserWorkspaceProfile();

  const stdId = input.id
    ? sanitizeDocumentId(input.id, 'std')
    : sanitizeDocumentId(`${input.category}_${input.code}_${Date.now()}`, 'std');
  const path = `users/${user.uid}/standards/${stdId}`;
  const ref = doc(db, 'users', user.uid, 'standards', stdId);

  const code = clampString(input.code, 64, 'API-CUSTOM');
  const label = clampString(input.label, 140, 'Custom API Standard');
  const cleanSpec = stripUndefinedDeep(input.spec);

  let op: OperationType = OperationType.GET;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      op = OperationType.UPDATE;
      await updateDoc(ref, {
        category: input.category,
        code,
        label,
        spec: cleanSpec,
        updatedAt: serverTimestamp(),
      });
    } else {
      op = OperationType.CREATE;
      await setDoc(ref, {
        id: stdId,
        ownerId: user.uid,
        category: input.category,
        code,
        label,
        spec: cleanSpec,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return stdId;
  } catch (error) {
    handleFirestoreError(error, op, path);
  }
}

export async function deleteApiStandardFromCloud(standardId: string): Promise<void> {
  if (isStandaloneFile || !auth || !db) return;
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/standards/${standardId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'standards', standardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudWellsOnce(uid: string): Promise<CloudWellRecord[]> {
  if (isStandaloneFile || !db) return [];
  const path = `users/${uid}/wells`;
  try {
    const q = query(
      collection(db, 'users', uid, 'wells'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? uid),
          name: String(data.name ?? 'Untitled Well'),
          field: String(data.field ?? ''),
          well: String(data.well ?? ''),
          activeLiftType: (data.activeLiftType ?? 'ESP') as ComputedCompletionModel['activeLiftType'],
          tdMdFt: Number(data.tdMdFt ?? 0),
          model: data.model as CompletionModel,
          updatedAtIso: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
