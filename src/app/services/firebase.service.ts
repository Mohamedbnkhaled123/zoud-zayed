import { Injectable } from '@angular/core';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail
} from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import { getFirebaseInstances } from '../firebase.config';
import { Child, SessionRecord, Specialist, UserCloudSettings } from '../models';

export interface UserProfileDoc extends Specialist {
  role: 'admin' | 'specialist';
  settings?: UserCloudSettings;
  dayItemOrders?: Record<string, string[]>;
}

/**
 * Recursively removes keys with `undefined` values because Firestore rejects `undefined`.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = stripUndefined(val);
      }
    }
    return cleaned as T;
  }
  return value;
}

@Injectable({
  providedIn: 'root'
})
export class FirebaseService {
  private readonly instances = getFirebaseInstances();

  get isEnabled(): boolean {
    return this.instances !== null;
  }

  // ==================== Auth ====================

  onAuthChange(callback: (user: User | null) => void): Unsubscribe {
    if (!this.instances) {
      return () => {};
    }
    return onAuthStateChanged(this.instances.auth, callback);
  }

  async signIn(email: string, password: string): Promise<User> {
    if (!this.instances) {
      throw new Error('Firebase Auth is not available in this environment');
    }
    const cred = await signInWithEmailAndPassword(this.instances.auth, email, password);
    return cred.user;
  }

  async signUp(email: string, password: string): Promise<User> {
    if (!this.instances) {
      throw new Error('Firebase Auth is not available in this environment');
    }
    const cred = await createUserWithEmailAndPassword(this.instances.auth, email, password);
    return cred.user;
  }

  async signOutUser(): Promise<void> {
    if (!this.instances) return;
    await signOut(this.instances.auth);
  }

  async resetPassword(email: string): Promise<void> {
    if (!this.instances) {
      throw new Error('Firebase Auth is not available in this environment');
    }
    await sendPasswordResetEmail(this.instances.auth, email);
  }

  // ==================== Firestore Subscriptions ====================

  subscribeUserProfile(
    uid: string,
    onData: (profile: UserProfileDoc | null) => void,
    onError?: (err: unknown) => void
  ): Unsubscribe {
    if (!this.instances) return () => {};
    const ref = doc(this.instances.db, 'users', uid);
    return onSnapshot(
      ref,
      snap => {
        if (snap.exists()) {
          onData({ id: snap.id, ...(snap.data() as Omit<UserProfileDoc, 'id'>) });
        } else {
          onData(null);
        }
      },
      err => onError?.(err)
    );
  }

  subscribeAllSpecialists(
    onData: (specialists: Specialist[]) => void,
    onError?: (err: unknown) => void
  ): Unsubscribe {
    if (!this.instances) return () => {};
    const q = query(collection(this.instances.db, 'users'), where('role', '==', 'specialist'));
    return onSnapshot(
      q,
      snap => {
        const list: Specialist[] = snap.docs.map(d => {
          const data = d.data() as Partial<UserProfileDoc>;
          return {
            id: d.id,
            name: data.name || '',
            email: data.email || '',
            specialty: data.specialty || '',
            phone: data.phone || '',
            role: 'specialist',
            isActive: data.isActive === true,
            createdAt: data.createdAt || ''
          };
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onData(list);
      },
      err => onError?.(err)
    );
  }

  subscribeUserChildren(
    uid: string,
    onData: (children: Child[]) => void,
    onError?: (err: unknown) => void
  ): Unsubscribe {
    if (!this.instances) return () => {};
    const q = query(collection(this.instances.db, 'children'), where('specialistId', '==', uid));
    return onSnapshot(
      q,
      snap => {
        const list: Child[] = snap.docs.map(d => ({
          ...(d.data() as Child),
          id: d.id
        }));
        list.sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
        onData(list);
      },
      err => onError?.(err)
    );
  }

  subscribeUserSessions(
    uid: string,
    onData: (sessions: SessionRecord[]) => void,
    onError?: (err: unknown) => void
  ): Unsubscribe {
    if (!this.instances) return () => {};
    const q = query(collection(this.instances.db, 'sessions'), where('specialistId', '==', uid));
    return onSnapshot(
      q,
      snap => {
        const list: SessionRecord[] = snap.docs.map(d => ({
          ...(d.data() as SessionRecord),
          id: d.id
        }));
        onData(list);
      },
      err => onError?.(err)
    );
  }

  // ==================== Firestore Writes ====================

  async setUserProfile(uid: string, data: Partial<UserProfileDoc>): Promise<void> {
    if (!this.instances) return;
    const ref = doc(this.instances.db, 'users', uid);
    await setDoc(ref, stripUndefined(data), { merge: true });
  }

  async deleteUserProfile(uid: string): Promise<void> {
    if (!this.instances) return;
    await deleteDoc(doc(this.instances.db, 'users', uid));
  }

  async saveChild(child: Child): Promise<void> {
    if (!this.instances) return;
    await setDoc(doc(this.instances.db, 'children', child.id), stripUndefined(child));
  }

  async saveChildrenBatch(children: Child[]): Promise<void> {
    if (!this.instances || children.length === 0) return;
    const batch = writeBatch(this.instances.db);
    for (const child of children) {
      batch.set(doc(this.instances.db, 'children', child.id), stripUndefined(child));
    }
    await batch.commit();
  }

  async deleteChildAndSessions(childId: string, sessionIds: string[]): Promise<void> {
    if (!this.instances) return;
    const batch = writeBatch(this.instances.db);
    batch.delete(doc(this.instances.db, 'children', childId));
    for (const sId of sessionIds) {
      batch.delete(doc(this.instances.db, 'sessions', sId));
    }
    await batch.commit();
  }

  async saveSession(session: SessionRecord): Promise<void> {
    if (!this.instances) return;
    await setDoc(doc(this.instances.db, 'sessions', session.id), stripUndefined(session));
  }

  async saveSessionsBatch(sessions: SessionRecord[]): Promise<void> {
    if (!this.instances || sessions.length === 0) return;
    const chunkSize = 400;
    for (let i = 0; i < sessions.length; i += chunkSize) {
      const batch = writeBatch(this.instances.db);
      for (const session of sessions.slice(i, i + chunkSize)) {
        batch.set(doc(this.instances.db, 'sessions', session.id), stripUndefined(session));
      }
      await batch.commit();
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    if (!this.instances) return;
    await deleteDoc(doc(this.instances.db, 'sessions', sessionId));
  }
}
