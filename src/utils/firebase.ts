import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged,
  signInAnonymously,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  onSnapshot, 
  serverTimestamp
} from 'firebase/firestore';

// Configuration loaded from provisioned firebase-applet-config.json
const firebaseConfig = {
  projectId: "gen-lang-client-0329026708",
  appId: "1:226240499432:web:fbcbc26a7edb00ffd2435d",
  apiKey: "AIzaSyDmKcAHeP1-GimQa-YjJQpEC8nleuS51mc",
  authDomain: "gen-lang-client-0329026708.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-kronastudiodaily-5b740bb6-26c0-4396-96a9-9f1345a8ee2e",
  storageBucket: "gen-lang-client-0329026708.firebasestorage.app",
  messagingSenderId: "226240499432",
  measurementId: "",
  oAuthClientId: "226240499432-7sbbtm2ao3e5v88amtqfsjvlrr22jo3t.apps.googleusercontent.com"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Initialize Firestore with specific provisioned databaseId
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export async function loginWithGoogle(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  await saveUserProfile(user);
  return user;
}

export async function loginAnonymously(): Promise<FirebaseUser> {
  const result = await signInAnonymously(auth);
  return result.user;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function getAuthToken(): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function getAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const token = await getAuthToken();
  return token
    ? { ...extraHeaders, Authorization: `Bearer ${token}` }
    : { ...extraHeaders };
}

export async function saveUserProfile(user: FirebaseUser): Promise<void> {
  if (!user) return;
  try {
    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, {
      id: user.uid,
      email: user.email || 'anonymous@jaiverse.local',
      displayName: user.displayName || 'Sovereign Traveler',
      photoURL: user.photoURL || '',
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    }, { merge: true });
  } catch (err) {
    console.warn("Could not sync user profile to Firestore (offline fallback):", err);
  }
}

export async function saveChatMessage(userId: string, message: {
  id: string;
  sender: 'user' | 'jai';
  text: string;
  tier: string;
  timestamp: string;
}): Promise<void> {
  if (!userId) return;
  try {
    const messagesCol = collection(db, 'users', userId, 'messages');
    await addDoc(messagesCol, {
      ...message,
      createdAtServer: serverTimestamp(),
    });
  } catch (err) {
    console.warn("Could not save message to Firestore (offline fallback):", err);
  }
}

export function subscribeToChatHistory(
  userId: string, 
  callback: (messages: any[]) => void
): () => void {
  if (!userId) return () => {};
  try {
    const messagesCol = collection(db, 'users', userId, 'messages');
    const q = query(messagesCol, orderBy('createdAtServer', 'asc'));
    return onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      callback(msgs);
    }, (err) => {
      console.warn("Firestore snapshot error (offline mode active):", err);
    });
  } catch (err) {
    console.warn("Firestore subscription error:", err);
    return () => {};
  }
}
