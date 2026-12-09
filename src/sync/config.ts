// YOUR FIREBASE SETTINGS GO HERE (see README: "Set up sign-in and sync").
//
// Firebase console -> Project settings (gear icon) -> General -> "Your apps" -> the web app -> "SDK setup and
// configuration" -> Config. Copy the object it shows and paste it below in place of `null`.
//
// These values are NOT secret: every website that uses Firebase sends them to the browser. What keeps your
// plan private is the Firestore security rule (in firestore.rules) that lets only you read your own plan.
//
// While this is null the app works fully offline and the Sync menu says sync isn't set up.
import type { FirebaseOptions } from 'firebase/app';

export const firebaseConfig: FirebaseOptions | null = null;
