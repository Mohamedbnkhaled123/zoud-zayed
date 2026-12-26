import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore
} from 'firebase/firestore';
import { FIREBASE_ENV } from './firebase.env';

export const ADMIN_EMAIL = 'ahmed.k.abdulsattar@gmail.com';
export const ADMIN_WHATSAPP_NUMBER = '01028777709';
export const ADMIN_WHATSAPP_INTL = '20102877709';

export const firebaseConfig = { ...FIREBASE_ENV };

export function isTestEnvironment(): boolean {
  const g = globalThis as Record<string, unknown>;
  if (typeof g['__vitest_worker__'] !== 'undefined') return true;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return true;
  return false;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let analyticsInitialized = false;

export function getFirebaseInstances(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} | null {
  if (isTestEnvironment() || typeof window === 'undefined') {
    return null;
  }

  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    console.warn(
      '[Zowad] Firebase environment variables (FIREBASE_API_KEY / FIREBASE_PROJECT_ID) are missing. Running in local fallback mode.'
    );
    return null;
  }

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }

  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }

  if (!cachedDb) {
    try {
      cachedDb = initializeFirestore(cachedApp, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        })
      });
    } catch {
      cachedDb = getFirestore(cachedApp);
    }
  }

  if (!analyticsInitialized && cachedApp) {
    analyticsInitialized = true;
    const appInstance = cachedApp;
    import('firebase/analytics')
      .then(async ({ isSupported, getAnalytics }) => {
        if (await isSupported()) {
          getAnalytics(appInstance);
        }
      })
      .catch(() => {
        // Ignore analytics init errors (e.g. ad-blockers or restricted environments)
      });
  }

  return {
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb
  };
}
