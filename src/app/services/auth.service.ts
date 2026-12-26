import { Injectable, signal, computed, inject, effect } from '@angular/core';
import { CurrentUser, Specialist } from '../models';
import { DataService } from './data.service';
import { ToastService } from './toast.service';
import { LanguageService } from './language.service';
import { FirebaseService, UserProfileDoc } from './firebase.service';
import { ADMIN_EMAIL, ADMIN_WHATSAPP_INTL, ADMIN_WHATSAPP_NUMBER } from '../firebase.config';
import { getTodayString } from '../utils/arabic-utils';

export { ADMIN_EMAIL, ADMIN_WHATSAPP_NUMBER, ADMIN_WHATSAPP_INTL };

export const ADMIN_USER: CurrentUser = {
  id: 'admin-1',
  name: 'أحمد خالد عبدالستار',
  email: ADMIN_EMAIL,
  role: 'admin',
  isActive: true,
  specialty: 'مدير ومسؤول المنظومة'
};

export interface RegisterSpecialistPayload {
  name: string;
  email: string;
  password: string;
  specialty: string;
  phone: string;
}

export interface AuthActionResult {
  success: boolean;
  message: string;
  isPendingActivation?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly dataService = inject(DataService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);
  private readonly firebase = inject(FirebaseService);

  private readonly CURRENT_USER_KEY = 'zowad_current_user_v2';
  private profileUnsub: (() => void) | null = null;
  private boundUid: string | null = null;
  private boundActiveState: boolean | null = null;

  readonly currentUser = signal<CurrentUser | null>(null);
  readonly authReady = signal<boolean>(!this.firebase.isEnabled);
  readonly isSubmitting = signal<boolean>(false);

  readonly isAuthenticated = computed(() => this.currentUser() !== null);
  readonly isActiveUser = computed(() => this.currentUser()?.isActive === true);
  readonly isPendingActivation = computed(
    () => this.currentUser() !== null && this.currentUser()?.isActive === false
  );
  readonly isAdmin = computed(
    () => this.currentUser()?.role === 'admin' && this.currentUser()?.isActive === true
  );
  readonly isSpecialist = computed(() => this.currentUser()?.role === 'specialist');

  constructor() {
    if (this.firebase.isEnabled) {
      this.initFirebaseAuthListener();
    } else {
      this.restoreLocalSession();
      // Keep offline/test currentUser.isActive synced when Admin toggles setSpecialistActive()
      effect(() => {
        const cur = this.currentUser();
        if (!cur || cur.role === 'admin') return;
        const spec = this.dataService.specialists().find(s => s.id === cur.id);
        if (spec && spec.isActive !== cur.isActive) {
          const updated: CurrentUser = { ...cur, isActive: spec.isActive };
          this.currentUser.set(updated);
          this.persistLocalSession(updated);
        }
      });
    }
  }

  private initFirebaseAuthListener(): void {
    this.firebase.onAuthChange(fbUser => {
      this.cleanupProfileListener();

      if (!fbUser) {
        this.currentUser.set(null);
        this.persistLocalSession(null);
        this.boundUid = null;
        this.boundActiveState = null;
        this.dataService.unbindFirestore(true);
        this.authReady.set(true);
        return;
      }

      const uid = fbUser.uid;
      const email = (fbUser.email || '').trim().toLowerCase();
      const isAdminEmail = email === ADMIN_EMAIL.toLowerCase();

      // Listen live to users/{uid} so Admin activation/deactivation applies immediately
      this.profileUnsub = this.firebase.subscribeUserProfile(
        uid,
        profile => {
          if (!profile) {
            if (isAdminEmail) {
              const adminDoc: Partial<UserProfileDoc> = {
                id: uid,
                name: fbUser.displayName || ADMIN_USER.name,
                email,
                role: 'admin',
                isActive: true,
                specialty: ADMIN_USER.specialty || '',
                phone: '',
                createdAt: getTodayString()
              };
              this.firebase
                .setUserProfile(uid, adminDoc)
                .catch(err => console.error('Failed to bootstrap admin profile', err));
            }
            const fallbackUser: CurrentUser = {
              id: uid,
              name: fbUser.displayName || (isAdminEmail ? ADMIN_USER.name : email.split('@')[0]),
              email,
              role: isAdminEmail ? 'admin' : 'specialist',
              isActive: isAdminEmail,
              specialty: isAdminEmail ? ADMIN_USER.specialty : ''
            };
            this.applyAuthenticatedUser(fallbackUser);
            this.authReady.set(true);
            return;
          }

          const resolvedRole: 'admin' | 'specialist' = isAdminEmail ? 'admin' : (profile.role || 'specialist');
          const resolvedActive = isAdminEmail ? true : profile.isActive === true;

          if (isAdminEmail && (profile.role !== 'admin' || profile.isActive !== true)) {
            this.firebase
              .setUserProfile(uid, { role: 'admin', isActive: true })
              .catch(() => {});
          }

          const user: CurrentUser = {
            id: uid,
            name: profile.name || (isAdminEmail ? ADMIN_USER.name : email.split('@')[0]),
            email: profile.email || email,
            role: resolvedRole,
            isActive: resolvedActive,
            specialty: profile.specialty || (isAdminEmail ? ADMIN_USER.specialty : ''),
            phone: profile.phone || ''
          };

          this.applyAuthenticatedUser(user);
          this.dataService.applyCloudUserPrefs(profile.settings, profile.dayItemOrders);
          this.authReady.set(true);
        },
        err => {
          console.error('Failed to subscribe to user profile:', err);
          this.authReady.set(true);
        }
      );
    });
  }

  private applyAuthenticatedUser(user: CurrentUser): void {
    const prev = this.currentUser();
    this.currentUser.set(user);
    this.persistLocalSession(user);

    const shouldRebind =
      this.boundUid !== user.id || this.boundActiveState !== user.isActive;

    if (shouldRebind) {
      this.boundUid = user.id;
      this.boundActiveState = user.isActive;
      if (user.isActive) {
        this.dataService.bindToUser(user.id, user.role === 'admin', true);
      } else {
        this.dataService.unbindFirestore(true);
      }

      // Live notification if Admin just activated or deactivated this logged-in specialist
      if (prev && prev.id === user.id && prev.isActive !== user.isActive) {
        if (user.isActive) {
          this.toast.showSuccess(this.lang.t('toast.accountNowActive'));
        } else {
          this.toast.showInfo(this.lang.t('toast.accountDeactivatedLive'));
        }
      }
    }
  }

  private cleanupProfileListener(): void {
    if (this.profileUnsub) {
      try {
        this.profileUnsub();
      } catch {
        // Ignore
      }
      this.profileUnsub = null;
    }
  }

  private restoreLocalSession(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const stored = localStorage.getItem(this.CURRENT_USER_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as CurrentUser;
        this.currentUser.set(parsed);
      } else {
        this.currentUser.set(null);
      }
    } catch {
      this.currentUser.set(null);
    }
  }

  private persistLocalSession(user: CurrentUser | null): void {
    if (typeof localStorage === 'undefined') return;
    if (user) {
      localStorage.setItem(this.CURRENT_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(this.CURRENT_USER_KEY);
    }
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  private mapFirebaseError(error: unknown): string {
    const code = (error as { code?: string })?.code || '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return this.lang.t('auth.errInvalidCredentials');
      case 'auth/email-already-in-use':
        return this.lang.t('auth.errEmailInUse');
      case 'auth/weak-password':
        return this.lang.t('auth.errWeakPassword');
      case 'auth/invalid-email':
        return this.lang.t('auth.errInvalidEmail');
      case 'auth/too-many-requests':
        return this.lang.t('auth.errTooManyRequests');
      case 'auth/network-request-failed':
        return this.lang.t('auth.errNetwork');
      default:
        return this.lang.t('auth.errGeneric');
    }
  }

  async loginWithEmail(emailInput: string, passwordInput: string): Promise<AuthActionResult> {
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput;

    if (!email || !this.isValidEmail(email)) {
      return { success: false, message: this.lang.t('auth.errInvalidEmail') };
    }
    if (!password || password.length < 6) {
      return { success: false, message: this.lang.t('auth.errWeakPassword') };
    }

    // Real Firebase Auth flow
    if (this.firebase.isEnabled) {
      this.isSubmitting.set(true);
      try {
        const fbUser = await this.firebase.signIn(email, password);
        const isAdminEmail = email === ADMIN_EMAIL.toLowerCase();
        this.toast.showSuccess(
          this.lang.t('toast.welcome', {
            name: fbUser.displayName || (isAdminEmail ? ADMIN_USER.name : email.split('@')[0])
          })
        );
        return { success: true, message: this.lang.t('toast.loggedIn') };
      } catch (err) {
        return { success: false, message: this.mapFirebaseError(err) };
      } finally {
        this.isSubmitting.set(false);
      }
    }

    // Offline / Test environment flow
    if (email === ADMIN_EMAIL.toLowerCase()) {
      const adminUser: CurrentUser = { ...ADMIN_USER, email };
      this.currentUser.set(adminUser);
      this.persistLocalSession(adminUser);
      this.toast.showSuccess(this.lang.t('toast.welcome', { name: adminUser.name }));
      return { success: true, message: this.lang.t('toast.loggedIn') };
    }

    const spec = this.dataService.specialists().find(s => s.email.toLowerCase() === email);
    if (!spec || spec.password !== password) {
      return { success: false, message: this.lang.t('auth.errInvalidCredentials') };
    }

    const user: CurrentUser = {
      id: spec.id,
      name: spec.name,
      email: spec.email,
      role: 'specialist',
      isActive: spec.isActive,
      specialty: spec.specialty,
      phone: spec.phone
    };
    this.currentUser.set(user);
    this.persistLocalSession(user);

    if (!spec.isActive) {
      this.toast.showInfo(this.lang.t('toast.pendingActivation'));
      return {
        success: true,
        isPendingActivation: true,
        message: this.lang.t('toast.pendingActivation')
      };
    }

    this.toast.showSuccess(this.lang.t('toast.welcome', { name: user.name }));
    return { success: true, message: this.lang.t('toast.loggedIn') };
  }

  async registerSpecialist(payload: RegisterSpecialistPayload): Promise<AuthActionResult> {
    const name = payload.name.trim();
    const email = payload.email.trim().toLowerCase();
    const password = payload.password;
    const specialty = payload.specialty.trim();
    const phone = payload.phone.trim();

    if (!name) {
      return { success: false, message: this.lang.t('auth.errName') };
    }
    if (!email || !this.isValidEmail(email)) {
      return { success: false, message: this.lang.t('auth.errInvalidEmail') };
    }
    if (!password || password.length < 6) {
      return { success: false, message: this.lang.t('auth.errWeakPassword') };
    }

    const isAdminEmail = email === ADMIN_EMAIL.toLowerCase();

    // Real Firebase Auth + Firestore registration flow
    if (this.firebase.isEnabled) {
      this.isSubmitting.set(true);
      try {
        const fbUser = await this.firebase.signUp(email, password);
        const profileDoc: UserProfileDoc = {
          id: fbUser.uid,
          name,
          email,
          specialty: isAdminEmail ? (specialty || ADMIN_USER.specialty || '') : specialty,
          phone,
          role: isAdminEmail ? 'admin' : 'specialist',
          isActive: isAdminEmail,
          createdAt: getTodayString(),
          settings: {
            enablePriceCalculation: false,
            defaultSessionPrice: 0
          },
          dayItemOrders: {}
        };

        await this.firebase.setUserProfile(fbUser.uid, profileDoc);

        if (isAdminEmail) {
          this.toast.showSuccess(this.lang.t('toast.welcome', { name }));
          return { success: true, message: this.lang.t('toast.loggedIn') };
        }

        this.toast.showInfo(this.lang.t('toast.registeredPending'));
        return {
          success: true,
          isPendingActivation: true,
          message: this.lang.t('toast.registeredPending')
        };
      } catch (err) {
        return { success: false, message: this.mapFirebaseError(err) };
      } finally {
        this.isSubmitting.set(false);
      }
    }

    // Offline / Test environment flow
    const existing = this.dataService.specialists().find(s => s.email.toLowerCase() === email);
    if (existing) {
      return { success: false, message: this.lang.t('auth.errEmailInUse') };
    }

    const newId = isAdminEmail
      ? ADMIN_USER.id
      : 'spec-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);

    if (!isAdminEmail) {
      const profile: Specialist = {
        id: newId,
        name,
        email,
        specialty,
        phone,
        role: 'specialist',
        isActive: false,
        password,
        isPasswordSet: true,
        createdAt: getTodayString()
      };
      this.dataService.registerSpecialistProfile(profile);
    }

    const user: CurrentUser = {
      id: newId,
      name,
      email,
      role: isAdminEmail ? 'admin' : 'specialist',
      isActive: isAdminEmail,
      specialty: isAdminEmail ? (specialty || ADMIN_USER.specialty) : specialty,
      phone
    };

    this.currentUser.set(user);
    this.persistLocalSession(user);

    if (isAdminEmail) {
      this.toast.showSuccess(this.lang.t('toast.welcome', { name }));
      return { success: true, message: this.lang.t('toast.loggedIn') };
    }

    this.toast.showInfo(this.lang.t('toast.registeredPending'));
    return {
      success: true,
      isPendingActivation: true,
      message: this.lang.t('toast.registeredPending')
    };
  }

  async sendPasswordReset(emailInput: string): Promise<AuthActionResult> {
    const email = emailInput.trim().toLowerCase();
    if (!email || !this.isValidEmail(email)) {
      return { success: false, message: this.lang.t('auth.errInvalidEmail') };
    }

    if (this.firebase.isEnabled) {
      this.isSubmitting.set(true);
      try {
        await this.firebase.resetPassword(email);
        this.toast.showSuccess(this.lang.t('auth.resetSent'));
        return { success: true, message: this.lang.t('auth.resetSent') };
      } catch (err) {
        return { success: false, message: this.mapFirebaseError(err) };
      } finally {
        this.isSubmitting.set(false);
      }
    }

    this.toast.showSuccess(this.lang.t('auth.resetSent'));
    return { success: true, message: this.lang.t('auth.resetSent') };
  }

  getAdminWhatsAppUrl(): string {
    const user = this.currentUser();
    const text = this.lang.isArabic()
      ? `السلام عليكم، قمت بتسجيل حساب أخصائي في نظام زود وأرجو تفعيل حسابي.\nالاسم: ${user?.name || ''}\nالبريد الإلكتروني: ${user?.email || ''}`
      : `Hello, I registered a specialist account on Zowad System and would like to activate it.\nName: ${user?.name || ''}\nEmail: ${user?.email || ''}`;
    return `https://wa.me/${ADMIN_WHATSAPP_INTL}?text=${encodeURIComponent(text)}`;
  }

  async logout(): Promise<void> {
    this.cleanupProfileListener();
    this.boundUid = null;
    this.boundActiveState = null;

    if (this.firebase.isEnabled) {
      try {
        await this.firebase.signOutUser();
      } catch (err) {
        console.error('Firebase signOut error:', err);
      }
      this.dataService.unbindFirestore(true);
    }

    this.currentUser.set(null);
    this.persistLocalSession(null);
    this.toast.showInfo(this.lang.t('toast.loggedOut'));
  }
}
