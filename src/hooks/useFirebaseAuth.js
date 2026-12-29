import { useCallback, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";

const MESSAGES = {
  "auth/email-already-in-use":
    "There’s already an account with that email. Sign in instead, or reset your password.",
  "auth/invalid-email": "That doesn’t look like a valid email address.",
  "auth/weak-password": "Use a password with at least 6 characters.",
  "auth/too-many-requests": "Too many attempts. Wait 15 minutes, or reset your password.",
  "auth/network-request-failed": "We couldn’t reach the server. Check your connection.",
  "auth/user-disabled": "This account has been disabled.",
};

export function authMessage(err) {
  return MESSAGES[err?.code] || err?.message || "Something went wrong. Please try again.";
}

/**
 * Accounts from the old WordPress blog have no Firebase password until their first
 * login here. /api/login checks the WordPress password and returns a sign-in token.
 */
async function signInWithWordPress(login, password) {
  const response = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login, password }),
  }).catch(() => null);
  if (response?.ok) {
    const { token } = await response.json();
    await signInWithCustomToken(auth, token);
    return;
  }
  if (response?.status === 429) throw new Error(MESSAGES["auth/too-many-requests"]);
  if (response?.status === 401) throw new Error("That login and password don’t match.");
  throw new Error("We couldn’t sign you in right now. Please try again.");
}

async function createAccount(user, displayName) {
  await setDoc(doc(db, "users", user.uid), {
    displayName: displayName.trim().slice(0, 80),
    role: "member",
    createdAt: serverTimestamp(),
  });
}

/** `account` is the users/{uid} document: `{ uid, displayName, role }`. */
export default function useFirebaseAuth() {
  const [user, setUser] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);

  useEffect(() => {
    let stopAccount = () => {};
    const stopAuth = onAuthStateChanged(auth, (firebaseUser) => {
      stopAccount();
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));
      if (!firebaseUser) {
        setAccount(null);
        setLoading(false);
        return;
      }
      stopAccount = onSnapshot(
        doc(db, "users", firebaseUser.uid),
        (snap) => {
          setAccount(snap.exists() ? { uid: snap.id, ...snap.data() } : null);
          setLoading(false);
        },
        () => {
          setAccount(null);
          setLoading(false);
        }
      );
    });
    return () => {
      stopAccount();
      stopAuth();
    };
  }, []);

  const signIn = useCallback(async (login, password) => {
    const name = login.trim();
    let signedIn = false;
    if (name.includes("@")) {
      try {
        await signInWithEmailAndPassword(auth, name, password);
        signedIn = true;
      } catch (err) {
        const wrongPassword = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"];
        if (!wrongPassword.includes(err.code)) throw err;
      }
    }
    if (!signedIn) await signInWithWordPress(name, password);

    // Accounts made in the Firebase console don't have a users document yet.
    const { currentUser } = auth;
    if (!(await getDoc(doc(db, "users", currentUser.uid))).exists()) {
      await createAccount(currentUser, currentUser.displayName || currentUser.email.split("@")[0]);
    }
  }, []);

  const register = useCallback(async (displayName, email, password) => {
    const { user: created } = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await createAccount(created, displayName);
    await updateProfile(created, { displayName: displayName.trim() });
    await sendEmailVerification(created);
  }, []);

  const resetPassword = useCallback((email) => sendPasswordResetEmail(auth, email.trim()), []);

  const resendVerification = useCallback(() => sendEmailVerification(auth.currentUser), []);

  /** Call after the user says they've clicked the link in their email. */
  const refreshVerification = useCallback(async () => {
    await auth.currentUser.reload();
    // The security rules read this from the token, so it needs a fresh one.
    await auth.currentUser.getIdToken(true);
    setEmailVerified(auth.currentUser.emailVerified);
    return auth.currentUser.emailVerified;
  }, []);

  const rename = useCallback(async (displayName) => {
    const name = displayName.trim().slice(0, 80);
    await updateDoc(doc(db, "users", auth.currentUser.uid), { displayName: name });
    await updateProfile(auth.currentUser, { displayName: name });
  }, []);

  const signOut = useCallback(() => firebaseSignOut(auth), []);

  const role = account?.role;
  return {
    user,
    account,
    loading,
    emailVerified,
    canDraft: ["contributor", "author", "editor", "admin"].includes(role),
    canPublish: ["author", "editor", "admin"].includes(role),
    canEditAll: ["editor", "admin"].includes(role),
    isAdmin: role === "admin",
    signIn,
    register,
    resetPassword,
    resendVerification,
    refreshVerification,
    rename,
    signOut,
  };
}
