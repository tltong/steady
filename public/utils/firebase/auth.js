import { firebaseServices } from "./firebase_services.js";

export async function currentUser() {
  const { auth } = await firebaseServices();
  await auth.authStateReady();
  return auth.currentUser;
}

export async function currentClaims(user) {
  return (await user.getIdTokenResult()).claims;
}

export async function createUser(email, password) {
  const { auth, authSdk } = await firebaseServices();
  return (await authSdk.createUserWithEmailAndPassword(auth, email, password)).user;
}

export async function signInUser(email, password) {
  const { auth, authSdk } = await firebaseServices();
  return (await authSdk.signInWithEmailAndPassword(auth, email, password)).user;
}

export async function signOutUser() {
  const { auth, authSdk } = await firebaseServices();
  await authSdk.signOut(auth);
}
