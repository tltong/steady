import { authServices } from "./firebase_clients.js";

export async function currentUser() {
  const { auth } = await authServices();
  await auth.authStateReady();
  return auth.currentUser;
}

export async function currentClaims(user) {
  return (await user.getIdTokenResult()).claims;
}

export async function createUser(email, password) {
  const { auth, authSdk } = await authServices();
  return (await authSdk.createUserWithEmailAndPassword(auth, email, password)).user;
}

export async function signInUser(email, password) {
  const { auth, authSdk } = await authServices();
  return (await authSdk.signInWithEmailAndPassword(auth, email, password)).user;
}

export async function signOutUser() {
  const { auth, authSdk } = await authServices();
  await authSdk.signOut(auth);
}
