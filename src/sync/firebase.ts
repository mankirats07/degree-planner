// The only file that talks to Firebase. It is loaded on demand (import('./firebase')), so the app starts
// without downloading Firebase, and works with no Firebase project at all.
//
// Data layout: one Firestore document per person, plans/<their user id> = { data, updatedAt }.
// firestore.rules only lets a signed-in user read and write the document with their own id.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { doc, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, setDoc } from 'firebase/firestore';
import type { FirebaseOptions } from 'firebase/app';
import type { RemotePlan } from './merge';

export interface Snapshot { remote: RemotePlan | null; fromCache: boolean; pendingWrites: boolean }

export function connect(config: FirebaseOptions) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  // Firestore keeps its own offline copy (IndexedDB): edits made offline upload when you're back online.
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  getRedirectResult(auth).catch(() => { /* only matters after a redirect sign-in; errors show via onUser */ });

  return {
    onUser(cb: (u: User | null) => void) { return onAuthStateChanged(auth, cb); },

    async signIn() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(auth, provider);
      } catch (e) {
        const code = (e as { code?: string }).code;
        // Some phones / installed-app windows block popups: fall back to a full-page redirect.
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') await signInWithRedirect(auth, provider);
        else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') throw e;
      }
    },

    signOut() { return signOut(auth); },

    watch(uid: string, cb: (s: Snapshot) => void, onError: (e: Error) => void) {
      return onSnapshot(doc(db, 'plans', uid), { includeMetadataChanges: true }, snap => cb({
        remote: snap.exists() ? (snap.data() as RemotePlan) : null,
        fromCache: snap.metadata.fromCache,
        pendingWrites: snap.metadata.hasPendingWrites,
      }), onError);
    },

    save(uid: string, r: RemotePlan) { return setDoc(doc(db, 'plans', uid), r); },
  };
}
export type FirebaseApi = ReturnType<typeof connect>;
