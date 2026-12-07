import { initializeApp, getApps } from "firebase/app";
import {
  GoogleAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const tokenKey = "omusiki_cms_token";

export const firebaseReady = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

let claiming = false;

export function sessionClaimInProgress() {
  return claiming;
}

async function claimSession(user: User) {
  const token = await user.getIdToken();
  const base = import.meta.env.VITE_API_URL || "http://localhost:3001";
  const response = await fetch(`${base}/api/auth/session`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error("Connexion impossible");
  const stored = await user.getIdToken();
  localStorage.setItem(tokenKey, stored);
  return stored;
}

export function firebaseAuth() {
  const app = getApps().find((item) => item.name === "cms") ?? initializeApp(config, "cms");
  return getAuth(app);
}

export async function remember(user: User) {
  const token = await user.getIdToken();
  localStorage.setItem(tokenKey, token);
  return token;
}

function claimSignIn(user: User) {
  return claimSession(user);
}

export async function signInWithEmail(email: string, password: string) {
  claiming = true;
  try {
    const result = await signInWithEmailAndPassword(firebaseAuth(), email, password);
    return claimSignIn(result.user);
  } finally {
    claiming = false;
  }
}

export async function signUpWithEmail(email: string, password: string, name: string) {
  claiming = true;
  try {
    const result = await createUserWithEmailAndPassword(firebaseAuth(), email, password);
    if (name) await updateProfile(result.user, { displayName: name });
    return claimSignIn(result.user);
  } finally {
    claiming = false;
  }
}

export async function signInWithGoogle() {
  claiming = true;
  try {
    const result = await signInWithPopup(firebaseAuth(), new GoogleAuthProvider());
    return claimSignIn(result.user);
  } finally {
    claiming = false;
  }
}

export async function signInWithApple() {
  claiming = true;
  try {
    const provider = new OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    const result = await signInWithPopup(firebaseAuth(), provider);
    return claimSignIn(result.user);
  } finally {
    claiming = false;
  }
}

export async function sendPasswordReset(email: string) {
  await sendPasswordResetEmail(firebaseAuth(), email);
}

export async function disconnectFirebase() {
  if (firebaseReady && getApps().some((app) => app.name === "cms")) await signOut(firebaseAuth());
}

export async function signOutFirebase() {
  await disconnectFirebase();
  localStorage.removeItem(tokenKey);
}
