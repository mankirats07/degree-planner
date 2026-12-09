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

export const firebaseConfig: FirebaseOptions | null = {
  apiKey: "AIzaSyDDf_FNP6LpETd59g6swzQ0AzMloClpAkQ",
  authDomain: "degree-planner-36e13.firebaseapp.com",
  projectId: "degree-planner-36e13",
  storageBucket: "degree-planner-36e13.firebasestorage.app",
  messagingSenderId: "291943531950",
  appId: "1:291943531950:web:3e56b4bc9257b33444b43f",
  measurementId: "G-75DC039YK8",
};
