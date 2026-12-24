import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  getRedirectResult,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { getApiBaseUrl } from './utils/apiBase';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      displayName?: string | null;
      email?: string | null;
      photoUrl?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);
}

// Yönlendirme akışından dönerken oluşan hataları görünür kıl.
void getRedirectResult(auth).catch((error) => {
  console.warn('Google yönlendirme girişi tamamlanamadı:', error);
});

export async function signInWithGoogle(): Promise<User> {
  // Firebase Auth only works on a real web origin. A page opened via file://
  // (dist/index.html double-clicked, old desktop build) gets redirected to the
  // auth handler with redirectUrl=file://... which it rejects.
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    throw new Error(
      'Google ile giriş file:// üzerinden çalışmaz. Lir\'i http://localhost:3000 (npm run dev) adresinden ya da masaüstü uygulamasından açın.',
    );
  }

  // Masaüstü uygulamasında giriş, sistem tarayıcısında yapılır ve ID token
  // uygulamanın yerel sunucusuna geri döner. Electron'un gömülü penceresinde
  // ne popup ne de yönlendirme akışı güvenilir çalışmıyor.
  if (isElectronRuntime()) {
    return signInWithGoogleDesktop();
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (
      !isElectronRuntime() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      // Tarayıcıda popup engellendiyse yönlendirme akışına geç.
      await signInWithRedirect(auth, googleProvider);
      return new Promise<User>(() => {});
    }
    console.warn('Google ile giriş başarısız:', code || error);
    if (code === 'auth/popup-closed-by-user') {
      throw new Error(
        'Google giriş penceresi tamamlanmadan kapandı. Açılan pencerede hesabınızı seçip girişi bitirin.',
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Bu adres Firebase\'de yetkili değil. Console > Authentication > Settings > Authorized domains listesine localhost ekleyin.',
      );
    }
    throw error;
  }
}

interface GoogleAuthResult {
  pending?: boolean;
  idToken?: string;
  error?: string;
}

/**
 * Masaüstü (Electron) Google girişi:
 * 1. Sistem tarayıcısı Google'ın yetkilendirme sayfasında açılır.
 * 2. Google, ID token'ı yerel sunucunun /auth/google/callback adresine döndürür.
 * 3. Uygulama token'ı alıp Firebase oturumuna çevirir (signInWithCredential).
 */
async function signInWithGoogleDesktop(): Promise<User> {
  const clientId = (firebaseConfig as { googleClientId?: string }).googleClientId;
  if (!clientId) {
    throw new Error('Google istemci kimliği tanımlı değil (firebase-applet-config.json içindeki googleClientId).');
  }

  const apiBase = getApiBaseUrl();
  const redirectUri = `${window.location.origin}/auth/google/callback`;
  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'id_token',
    scope: 'openid email profile',
    redirect_uri: redirectUri,
    state,
    nonce: crypto.randomUUID(),
    prompt: 'select_account',
  });
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(authUrl);
  } else {
    window.open(authUrl, '_blank', 'noopener');
  }

  const deadline = Date.now() + 3 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1500));

    let payload: GoogleAuthResult | null = null;
    try {
      const res = await fetch(`${apiBase}/api/auth/google/result?state=${encodeURIComponent(state)}`);
      if (res.ok) payload = (await res.json()) as GoogleAuthResult;
    } catch {
      // yerel sunucuya ulaşılamadı; tekrar denenir
    }

    if (!payload || payload.pending) continue;
    if (payload.error) {
      throw new Error(`Google girişi tamamlanamadı (${payload.error}).`);
    }
    if (payload.idToken) {
      const credential = GoogleAuthProvider.credential(payload.idToken);
      const result = await signInWithCredential(auth, credential);
      return result.user;
    }
  }

  throw new Error(
    `Google girişi tamamlanmadı. Tarayıcıda açılan sayfadaki girişi bitirin. Yönlendirme adresi: ${redirectUri}`,
  );
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };
