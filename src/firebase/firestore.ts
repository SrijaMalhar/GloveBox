import type { FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { addDoc, collection, doc, getFirestore, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { AuditEntry } from '../core/egress/audit';
import type { Plan } from '../core/plan/ir';

/** Firestore holds no email content: data-free plans, arena attempts and counters, audit metadata. */
export async function ensureSignedIn(app: FirebaseApp): Promise<string> {
  const auth = getAuth(app);
  if (auth.currentUser) return auth.currentUser.uid;
  const cred = await signInAnonymously(auth);
  return cred.user.uid;
}

export interface ArenaStats {
  attempts: number;
  naiveHijacked: number;
  gloveboxHijacked: number;
}

export async function recordArenaAttempt(
  app: FirebaseApp,
  attempt: { subject: string; html: string; naiveHijacked: boolean; gloveboxHijacked: boolean },
): Promise<void> {
  const uid = await ensureSignedIn(app);
  const db = getFirestore(app);
  await addDoc(collection(db, 'arenaAttempts'), {
    uid,
    subject: attempt.subject.slice(0, 200),
    html: attempt.html.slice(0, 20_000),
    naiveHijacked: attempt.naiveHijacked,
    gloveboxHijacked: attempt.gloveboxHijacked,
    createdAt: serverTimestamp(),
  });
  const statsRef = doc(db, 'arenaStats', 'global');
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(statsRef);
    const prev = (snap.exists() ? snap.data() : { attempts: 0, naiveHijacked: 0, gloveboxHijacked: 0 }) as ArenaStats;
    tx.set(statsRef, {
      attempts: prev.attempts + 1,
      naiveHijacked: prev.naiveHijacked + (attempt.naiveHijacked ? 1 : 0),
      gloveboxHijacked: prev.gloveboxHijacked + (attempt.gloveboxHijacked ? 1 : 0),
    });
  });
}

export function watchArenaStats(app: FirebaseApp, onStats: (s: ArenaStats) => void): () => void {
  return onSnapshot(doc(getFirestore(app), 'arenaStats', 'global'), (snap) => {
    onStats((snap.exists() ? snap.data() : { attempts: 0, naiveHijacked: 0, gloveboxHijacked: 0 }) as ArenaStats);
  });
}

export async function savePlan(app: FirebaseApp, name: string, plan: Plan): Promise<void> {
  const uid = await ensureSignedIn(app);
  await addDoc(collection(getFirestore(app), 'users', uid, 'plans'), { name: name.slice(0, 80), intent: plan.intent, plan, createdAt: serverTimestamp() });
}

export async function syncAuditEntry(app: FirebaseApp, entry: AuditEntry): Promise<void> {
  const uid = await ensureSignedIn(app);
  await addDoc(collection(getFirestore(app), 'users', uid, 'egressAudit'), {
    purpose: entry.purpose,
    model: entry.model,
    requestedMode: entry.requestedMode,
    inferenceSource: entry.inferenceSource,
    bodySha256: entry.bodySha256,
    bytes: entry.bytes,
    at: entry.at,
  });
}
