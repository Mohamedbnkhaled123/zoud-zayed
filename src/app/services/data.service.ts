import { Injectable, signal, computed, inject } from '@angular/core';
import {
  Specialist,
  Child,
  CoverChildProfile,
  SessionRecord,
  SystemSettings,
  UserCloudSettings,
  AttendanceStatus,
  isBillableSessionStatus
} from '../models';
import {
  getTodayString,
  calculateDurationMinutes,
  formatLocalizedDate
} from '../utils/arabic-utils';
import { ToastService } from './toast.service';
import { LanguageService } from './language.service';
import { FirebaseService } from './firebase.service';

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);
  private readonly firebase = inject(FirebaseService);

  private readonly SPECIALISTS_KEY = 'zowad_specialists_v1';
  private readonly CHILDREN_KEY = 'zowad_children_v1';
  private readonly SESSIONS_KEY = 'zowad_sessions_v1';
  private readonly SETTINGS_KEY = 'zowad_settings_v1';
  private readonly DAY_ORDERS_KEY = 'zowad_day_orders_v1';
  private readonly LEGACY_MIGRATED_KEY = 'zowad_legacy_migrated_v1';

  private activeCloudUid: string | null = null;
  private cloudUnsubscribers: (() => void)[] = [];

  // State Signals - Empty by default (No hardcoded dummy data)
  readonly specialists = signal<Specialist[]>([]);
  readonly children = signal<Child[]>([]);
  readonly sessions = signal<SessionRecord[]>([]);
  readonly dayItemOrders = signal<Record<string, string[]>>({});
  readonly isSyncing = signal<boolean>(false);
  readonly isMigratingLegacy = signal<boolean>(false);
  readonly legacyLocalSummary = signal<{ childrenCount: number; sessionsCount: number } | null>(null);
  readonly settings = signal<SystemSettings>({
    enablePriceCalculation: false,
    defaultSessionPrice: 0,
    theme: 'light'
  });

  constructor() {
    if (!this.firebase.isEnabled) {
      this.loadFromStorage();
    } else {
      this.detectLegacyLocalData();
    }
  }

  /**
   * Detects pre-Firebase localStorage data (zowad_children_v1 / zowad_sessions_v1)
   * so the user can upload it to Cloud Firestore with one click.
   */
  detectLegacyLocalData(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (localStorage.getItem(this.LEGACY_MIGRATED_KEY) === 'true') {
        this.legacyLocalSummary.set(null);
        return;
      }
      const rawChildren = localStorage.getItem(this.CHILDREN_KEY);
      const rawSessions = localStorage.getItem(this.SESSIONS_KEY);
      const parsedChildren: Child[] = rawChildren ? JSON.parse(rawChildren) : [];
      const parsedSessions: SessionRecord[] = rawSessions ? JSON.parse(rawSessions) : [];

      if (parsedChildren.length > 0 || parsedSessions.length > 0) {
        this.legacyLocalSummary.set({
          childrenCount: parsedChildren.length,
          sessionsCount: parsedSessions.length
        });
      } else {
        this.legacyLocalSummary.set(null);
      }
    } catch {
      this.legacyLocalSummary.set(null);
    }
  }

  /**
   * Uploads pre-Firebase localStorage children, sessions, settings, and manual ordering
   * to the active user's Cloud Firestore workspace silently (no toast notifications).
   */
  async migrateLegacyLocalDataToCloud(uid: string): Promise<boolean> {
    if (!uid || typeof localStorage === 'undefined' || this.isMigratingLegacy()) {
      return false;
    }

    this.isMigratingLegacy.set(true);
    try {
      const rawChildren = localStorage.getItem(this.CHILDREN_KEY);
      const rawSessions = localStorage.getItem(this.SESSIONS_KEY);
      const rawSettings = localStorage.getItem(this.SETTINGS_KEY);
      const rawDayOrders = localStorage.getItem(this.DAY_ORDERS_KEY);

      const legacyChildren: Child[] = rawChildren ? JSON.parse(rawChildren) : [];
      const legacySessions: SessionRecord[] = rawSessions ? JSON.parse(rawSessions) : [];
      const legacySettings: Partial<SystemSettings> | null = rawSettings ? JSON.parse(rawSettings) : null;
      const legacyDayOrders: Record<string, string[]> | null = rawDayOrders ? JSON.parse(rawDayOrders) : null;

      if (legacyChildren.length === 0 && legacySessions.length === 0) {
        this.legacyLocalSummary.set(null);
        return false;
      }

      const existingChildIds = new Set(this.children().map(c => c.id));
      const existingSessionIds = new Set(this.sessions().map(s => s.id));

      const childrenToUpload: Child[] = legacyChildren
        .filter(c => !existingChildIds.has(c.id))
        .map(c => ({ ...c, specialistId: uid }));

      const sessionsToUpload: SessionRecord[] = legacySessions
        .filter(s => !existingSessionIds.has(s.id))
        .map(s => ({ ...s, specialistId: uid }));

      if (this.firebase.isEnabled) {
        const chunkSize = 400;
        for (let i = 0; i < childrenToUpload.length; i += chunkSize) {
          await this.firebase.saveChildrenBatch(childrenToUpload.slice(i, i + chunkSize));
        }
        await this.firebase.saveSessionsBatch(sessionsToUpload);
      }

      if (childrenToUpload.length > 0) {
        this.children.update(list => [...list, ...childrenToUpload]);
      }
      if (sessionsToUpload.length > 0) {
        this.sessions.update(list => [...list, ...sessionsToUpload]);
      }
      if (legacySettings) {
        this.settings.update(s => ({
          ...s,
          enablePriceCalculation: Boolean(legacySettings.enablePriceCalculation),
          defaultSessionPrice: Number(legacySettings.defaultSessionPrice) || 0
        }));
      }
      if (legacyDayOrders && Object.keys(legacyDayOrders).length > 0) {
        this.dayItemOrders.update(cur => ({ ...legacyDayOrders, ...cur }));
      }

      this.persist();
      this.syncUserPrefsToCloud();

      localStorage.setItem(this.LEGACY_MIGRATED_KEY, 'true');
      this.legacyLocalSummary.set(null);
      return true;
    } catch (err) {
      console.error('Failed to migrate legacy local data to Firestore:', err);
      return false;
    } finally {
      this.isMigratingLegacy.set(false);
    }
  }

  /**
   * Binds real-time Firestore listeners for the authenticated active user.
   */
  bindToUser(uid: string, isAdmin: boolean, isActive: boolean): void {
    this.unbindFirestore(false);

    if (!isActive && !isAdmin) {
      this.clearInMemoryWorkspace();
      return;
    }

    this.activeCloudUid = uid;

    if (!this.firebase.isEnabled) {
      return;
    }

    // Load cached offline data immediately while live Firestore snapshot connects
    this.loadScopedCache(uid);
    this.isSyncing.set(true);

    let pendingStreams = isAdmin ? 3 : 2;
    const markStreamReady = () => {
      pendingStreams = Math.max(0, pendingStreams - 1);
      if (pendingStreams === 0) {
        this.isSyncing.set(false);
      }
    };

    const unsubChildren = this.firebase.subscribeUserChildren(
      uid,
      list => {
        this.children.set(list);
        this.persist();
        markStreamReady();
      },
      err => {
        console.error('Firestore children sync error:', err);
        markStreamReady();
      }
    );

    const unsubSessions = this.firebase.subscribeUserSessions(
      uid,
      list => {
        this.sessions.set(list);
        this.persist();
        markStreamReady();
      },
      err => {
        console.error('Firestore sessions sync error:', err);
        markStreamReady();
      }
    );

    this.cloudUnsubscribers.push(unsubChildren, unsubSessions);

    if (isAdmin) {
      const unsubSpecs = this.firebase.subscribeAllSpecialists(
        list => {
          this.specialists.set(list);
          this.persist();
          markStreamReady();
        },
        err => {
          console.error('Firestore specialists sync error:', err);
          markStreamReady();
        }
      );
      this.cloudUnsubscribers.push(unsubSpecs);
    } else {
      this.specialists.set([]);
    }
  }

  /**
   * Applies synced per-specialist settings and manual day orders from users/{uid}.
   */
  applyCloudUserPrefs(cloudSettings?: UserCloudSettings, cloudDayOrders?: Record<string, string[]>): void {
    if (cloudSettings) {
      this.settings.update(s => ({
        ...s,
        enablePriceCalculation: Boolean(cloudSettings.enablePriceCalculation),
        defaultSessionPrice: Number(cloudSettings.defaultSessionPrice) || 0
      }));
    }
    if (cloudDayOrders) {
      this.dayItemOrders.set(cloudDayOrders);
    }
    this.persist();
  }

  /**
   * Unsubscribes all active Firestore listeners (e.g. on logout or deactivation).
   */
  unbindFirestore(clearState = true): void {
    for (const unsub of this.cloudUnsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.cloudUnsubscribers = [];
    this.activeCloudUid = null;
    this.isSyncing.set(false);

    if (clearState) {
      this.clearInMemoryWorkspace();
    }
  }

  private clearInMemoryWorkspace(): void {
    this.children.set([]);
    this.sessions.set([]);
    this.specialists.set([]);
    this.dayItemOrders.set({});
    this.settings.update(s => ({
      ...s,
      enablePriceCalculation: false,
      defaultSessionPrice: 0
    }));
  }

  private loadScopedCache(uid: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const storedChildren = localStorage.getItem(`${this.CHILDREN_KEY}_${uid}`);
      const storedSessions = localStorage.getItem(`${this.SESSIONS_KEY}_${uid}`);
      const storedSettings = localStorage.getItem(`${this.SETTINGS_KEY}_${uid}`);
      const storedDayOrders = localStorage.getItem(`${this.DAY_ORDERS_KEY}_${uid}`);

      if (storedChildren) this.children.set(JSON.parse(storedChildren));
      if (storedSessions) this.sessions.set(JSON.parse(storedSessions));
      if (storedSettings) {
        const parsed = JSON.parse(storedSettings);
        this.settings.update(s => ({ ...s, ...parsed }));
      }
      if (storedDayOrders) this.dayItemOrders.set(JSON.parse(storedDayOrders));
    } catch {
      // Ignore corrupt cache
    }
  }

  private syncUserPrefsToCloud(): void {
    if (!this.firebase.isEnabled || !this.activeCloudUid) return;
    const curSettings = this.settings();
    this.firebase
      .setUserProfile(this.activeCloudUid, {
        settings: {
          enablePriceCalculation: curSettings.enablePriceCalculation,
          defaultSessionPrice: curSettings.defaultSessionPrice
        },
        dayItemOrders: this.dayItemOrders()
      })
      .catch(err => console.error('Failed to sync user preferences to Firestore', err));
  }

  private loadFromStorage(): void {
    if (typeof localStorage === 'undefined') return;

    try {
      const storedSpecialists = localStorage.getItem(this.SPECIALISTS_KEY);
      const storedChildren = localStorage.getItem(this.CHILDREN_KEY);
      const storedSessions = localStorage.getItem(this.SESSIONS_KEY);
      const storedSettings = localStorage.getItem(this.SETTINGS_KEY);
      const storedDayOrders = localStorage.getItem(this.DAY_ORDERS_KEY);

      if (storedSpecialists) {
        this.specialists.set(JSON.parse(storedSpecialists));
      }
      if (storedChildren) {
        this.children.set(JSON.parse(storedChildren));
      }
      if (storedSessions) {
        this.sessions.set(JSON.parse(storedSessions));
      }
      if (storedSettings) {
        this.settings.set(JSON.parse(storedSettings));
      }
      if (storedDayOrders) {
        this.dayItemOrders.set(JSON.parse(storedDayOrders));
      }
    } catch {
      // Keep clean empty state on storage parse failure
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (this.firebase.isEnabled && this.activeCloudUid) {
        const uid = this.activeCloudUid;
        localStorage.setItem(`${this.CHILDREN_KEY}_${uid}`, JSON.stringify(this.children()));
        localStorage.setItem(`${this.SESSIONS_KEY}_${uid}`, JSON.stringify(this.sessions()));
        localStorage.setItem(`${this.SETTINGS_KEY}_${uid}`, JSON.stringify(this.settings()));
        localStorage.setItem(`${this.DAY_ORDERS_KEY}_${uid}`, JSON.stringify(this.dayItemOrders()));
      } else {
        localStorage.setItem(this.SPECIALISTS_KEY, JSON.stringify(this.specialists()));
        localStorage.setItem(this.CHILDREN_KEY, JSON.stringify(this.children()));
        localStorage.setItem(this.SESSIONS_KEY, JSON.stringify(this.sessions()));
        localStorage.setItem(this.SETTINGS_KEY, JSON.stringify(this.settings()));
        localStorage.setItem(this.DAY_ORDERS_KEY, JSON.stringify(this.dayItemOrders()));
      }
    } catch (e) {
      console.error('Failed to save to localStorage', e);
    }
  }

  // Specialist Actions
  addSpecialist(
    name: string,
    specialty: string,
    phone: string,
    createdAt?: string,
    email = '',
    isActive = false
  ): Specialist {
    const newSpecialist: Specialist = {
      id: 'spec-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      specialty: specialty.trim(),
      phone: phone.trim(),
      role: 'specialist',
      isActive,
      password: '',
      isPasswordSet: false,
      createdAt: createdAt && createdAt.trim() ? createdAt.trim() : getTodayString()
    };

    this.specialists.update(list => [...list, newSpecialist]);
    this.persist();
    if (this.firebase.isEnabled) {
      this.firebase
        .setUserProfile(newSpecialist.id, { ...newSpecialist, role: 'specialist' })
        .catch(err => console.error('Failed to save specialist to Firestore', err));
    }
    this.toast.showSuccess(this.lang.t('toast.specialistAdded', { name: newSpecialist.name }));
    return newSpecialist;
  }

  registerSpecialistProfile(profile: Specialist): void {
    this.specialists.update(list => {
      const exists = list.some(s => s.id === profile.id);
      if (exists) {
        return list.map(s => (s.id === profile.id ? profile : s));
      }
      return [profile, ...list];
    });
    this.persist();
  }

  setSpecialistActive(id: string, isActive: boolean): void {
    const spec = this.specialists().find(s => s.id === id);
    if (!spec) return;

    this.specialists.update(list =>
      list.map(s => (s.id === id ? { ...s, isActive } : s))
    );
    this.persist();

    if (this.firebase.isEnabled) {
      this.firebase
        .setUserProfile(id, { isActive })
        .catch(err => {
          console.error('Failed to update specialist active status in Firestore', err);
          this.toast.showError(this.lang.t('toast.syncError'));
        });
    }

    if (isActive) {
      this.toast.showSuccess(this.lang.t('toast.specialistActivated', { name: spec.name }));
    } else {
      this.toast.showInfo(this.lang.t('toast.specialistDeactivated', { name: spec.name }));
    }
  }

  updateSpecialist(updated: Specialist): void {
    this.specialists.update(list => list.map(s => (s.id === updated.id ? updated : s)));
    this.persist();
    if (this.firebase.isEnabled) {
      this.firebase
        .setUserProfile(updated.id, {
          name: updated.name,
          email: updated.email,
          specialty: updated.specialty,
          phone: updated.phone,
          isActive: updated.isActive,
          createdAt: updated.createdAt
        })
        .catch(err => console.error('Failed to update specialist in Firestore', err));
    }
    this.toast.showSuccess(this.lang.t('toast.updated'));
  }

  deleteSpecialist(id: string): void {
    const spec = this.specialists().find(s => s.id === id);
    if (!spec) return;

    this.specialists.update(list => list.filter(s => s.id !== id));
    this.persist();
    if (this.firebase.isEnabled) {
      this.firebase
        .deleteUserProfile(id)
        .catch(err => console.error('Failed to delete specialist from Firestore', err));
    }
    this.toast.showInfo(this.lang.t('toast.deleted'));
  }

  // Children Actions
  private getNextChildSortOrder(): number {
    const list = this.children();
    if (list.length === 0) return 0;
    let maxOrder = -1;
    list.forEach((c, idx) => {
      const ord = c.sortOrder !== undefined ? c.sortOrder : idx;
      if (ord > maxOrder) maxOrder = ord;
    });
    return maxOrder + 1;
  }

  addChild(childData: Omit<Child, 'id' | 'createdAt'>): Child {
    const newChild: Child = {
      ...childData,
      sortOrder: childData.sortOrder !== undefined ? childData.sortOrder : this.getNextChildSortOrder(),
      id: 'child-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      createdAt: getTodayString()
    };

    this.children.update(list => [...list, newChild]);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveChild(newChild)
        .catch(err => console.error('Failed to save child to Firestore', err));
    }
    this.toast.showSuccess(this.lang.t('toast.childAdded', { name: newChild.name }));
    return newChild;
  }

  addChildrenGroup(childrenList: Omit<Child, 'id' | 'createdAt'>[]): Child[] {
    if (!childrenList || childrenList.length === 0) return [];

    const now = Date.now();
    const today = getTodayString();
    const baseOrder = this.getNextChildSortOrder();
    const newChildren: Child[] = childrenList.map((item, index) => ({
      ...item,
      sortOrder: item.sortOrder !== undefined ? item.sortOrder : baseOrder + index,
      id: 'child-' + (now + index),
      createdAt: today
    }));

    this.children.update(list => [...list, ...newChildren]);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveChildrenBatch(newChildren)
        .catch(err => console.error('Failed to batch-save children to Firestore', err));
    }
    this.toast.showSuccess(this.lang.t('toast.childrenAdded', { count: newChildren.length }));
    return newChildren;
  }

  updateChild(updated: Child): void {
    this.children.update(list => list.map(c => (c.id === updated.id ? updated : c)));
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveChild(updated)
        .catch(err => console.error('Failed to update child in Firestore', err));
    }
    this.toast.showSuccess(this.lang.t('toast.updated'));
  }

  private pruneKeyFromDayOrders(itemKey: string): void {
    const current = this.dayItemOrders();
    let changed = false;
    const next: Record<string, string[]> = {};
    for (const [dateKey, keys] of Object.entries(current)) {
      if (keys.includes(itemKey)) {
        const filtered = keys.filter(k => k !== itemKey);
        if (filtered.length > 0) {
          next[dateKey] = filtered;
        }
        changed = true;
      } else {
        next[dateKey] = keys;
      }
    }
    if (changed) {
      this.dayItemOrders.set(next);
    }
  }

  deleteChild(id: string): void {
    const child = this.children().find(c => c.id === id);
    if (!child) return;

    const childSessionIds = this.sessions()
      .filter(s => s.childId === id)
      .map(s => s.id);

    this.children.update(list => list.filter(c => c.id !== id));
    this.sessions.update(list => list.filter(s => s.childId !== id));
    this.pruneKeyFromDayOrders(`child:${id}`);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .deleteChildAndSessions(id, childSessionIds)
        .catch(err => console.error('Failed to delete child from Firestore', err));
      this.syncUserPrefsToCloud();
    }
    this.toast.showInfo(this.lang.t('toast.deleted'));
  }

  /**
   * Manually reorder a child up or down within a visible list of child IDs.
   * Swaps sortOrder between the child and its adjacent visible sibling and persists.
   */
  reorderChild(
    childId: string,
    direction: 'up' | 'down',
    visibleChildIds: string[],
    excludeDateKey?: string
  ): boolean {
    const idx = visibleChildIds.indexOf(childId);
    if (idx === -1) return false;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= visibleChildIds.length) return false;

    const targetId = visibleChildIds[swapIdx];

    // Ensure every child has a sequential sortOrder first
    const ordered = [...this.children()].sort(
      (a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER)
    );
    const normalized = ordered.map((c, i) => ({ ...c, sortOrder: i }));

    const aIdx = normalized.findIndex(c => c.id === childId);
    const bIdx = normalized.findIndex(c => c.id === targetId);
    if (aIdx === -1 || bIdx === -1) return false;

    const tempOrder = normalized[aIdx].sortOrder;
    normalized[aIdx] = { ...normalized[aIdx], sortOrder: normalized[bIdx].sortOrder };
    normalized[bIdx] = { ...normalized[bIdx], sortOrder: tempOrder };

    normalized.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    this.children.set(normalized);

    // Keep any date-specific order maps synced when swapping two permanent children
    const keyA = `child:${childId}`;
    const keyB = `child:${targetId}`;
    const currentOrders = this.dayItemOrders();
    let ordersChanged = false;
    const updatedOrders: Record<string, string[]> = {};
    for (const [dateKey, keys] of Object.entries(currentOrders)) {
      if (dateKey === excludeDateKey) {
        updatedOrders[dateKey] = keys;
        continue;
      }
      const idxA = keys.indexOf(keyA);
      const idxB = keys.indexOf(keyB);
      if (idxA !== -1 && idxB !== -1) {
        const copy = [...keys];
        copy[idxA] = keyB;
        copy[idxB] = keyA;
        updatedOrders[dateKey] = copy;
        ordersChanged = true;
      } else {
        updatedOrders[dateKey] = keys;
      }
    }
    if (ordersChanged) {
      this.dayItemOrders.set(updatedOrders);
    }

    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveChildrenBatch(normalized)
        .catch(err => console.error('Failed to save reordered children to Firestore', err));
      if (ordersChanged) {
        this.syncUserPrefsToCloud();
      }
    }
    return true;
  }

  /**
   * Manually reorder items in Days Log (supports both regular children and extra cover sessions).
   */
  reorderDayItem(dateKey: string, itemKey: string, direction: 'up' | 'down', visibleKeys: string[]): boolean {
    const idx = visibleKeys.indexOf(itemKey);
    if (idx === -1) return false;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= visibleKeys.length) return false;

    const nextKeys = [...visibleKeys];
    const tmp = nextKeys[idx];
    nextKeys[idx] = nextKeys[swapIdx];
    nextKeys[swapIdx] = tmp;

    this.dayItemOrders.update(map => ({
      ...map,
      [dateKey]: nextKeys
    }));

    // If both swapped items are regular children, also sync their global child sortOrder
    const otherKey = visibleKeys[swapIdx];
    if (itemKey.startsWith('child:') && otherKey.startsWith('child:')) {
      const regularVisibleIds = visibleKeys
        .filter(k => k.startsWith('child:'))
        .map(k => k.slice('child:'.length));
      this.reorderChild(itemKey.slice('child:'.length), direction, regularVisibleIds, dateKey);
      this.syncUserPrefsToCloud();
    } else {
      this.persist();
      this.syncUserPrefsToCloud();
    }

    return true;
  }

  // Attendance & Session Recording (Attend, Cancel, No Show) with Instant Undo
  recordAttendance(
    childId: string,
    specialistId: string,
    date: string,
    status: AttendanceStatus,
    price?: number,
    notes?: string,
    isCover?: boolean,
    coveredSpecialistName?: string,
    coveredSpecialistId?: string,
    startTime?: string,
    endTime?: string,
    durationMinutes?: number
  ): SessionRecord {
    const child = this.children().find(c => c.id === childId);
    const effectivePrice = price !== undefined
      ? price
      : (child?.sessionPrice && child.sessionPrice > 0
        ? child.sessionPrice
        : (this.settings().enablePriceCalculation && this.settings().defaultSessionPrice > 0
          ? this.settings().defaultSessionPrice
          : 0));

    const effectiveStart = startTime !== undefined ? startTime : child?.defaultStartTime;
    const effectiveEnd = endTime !== undefined ? endTime : child?.defaultEndTime;
    const effectiveDuration = durationMinutes !== undefined
      ? durationMinutes
      : (calculateDurationMinutes(effectiveStart, effectiveEnd) || child?.sessionDurationMinutes);

    const existingIndex = this.sessions().findIndex(
      s => s.childId === childId && s.date === date && s.specialistId === specialistId
    );

    const previousSnapshot: SessionRecord | null = existingIndex >= 0
      ? { ...this.sessions()[existingIndex] }
      : null;

    let recordedSession: SessionRecord;

    if (existingIndex >= 0) {
      const existing = this.sessions()[existingIndex];
      recordedSession = {
        ...existing,
        status,
        specialistId,
        price: effectivePrice,
        notes: notes !== undefined ? notes : existing.notes,
        isCover: isCover !== undefined ? isCover : existing.isCover,
        coveredSpecialistName: coveredSpecialistName !== undefined ? coveredSpecialistName : existing.coveredSpecialistName,
        coveredSpecialistId: coveredSpecialistId !== undefined ? coveredSpecialistId : existing.coveredSpecialistId,
        startTime: effectiveStart !== undefined ? effectiveStart : existing.startTime,
        endTime: effectiveEnd !== undefined ? effectiveEnd : existing.endTime,
        durationMinutes: effectiveDuration !== undefined ? effectiveDuration : existing.durationMinutes
      };

      const updated = [...this.sessions()];
      updated[existingIndex] = recordedSession;
      this.sessions.set(updated);
    } else {
      recordedSession = {
        id: 'sess-' + Date.now() + '-' + Math.floor(Math.random() * 10000),
        childId,
        specialistId,
        date,
        status,
        price: effectivePrice,
        startTime: effectiveStart || '',
        endTime: effectiveEnd || '',
        durationMinutes: effectiveDuration,
        isCover: !!isCover,
        coveredSpecialistName: coveredSpecialistName || '',
        coveredSpecialistId: coveredSpecialistId || '',
        notes: notes || '',
        createdAt: getTodayString()
      };
      this.sessions.update(list => [...list, recordedSession]);
    }

    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveSession(recordedSession)
        .catch(err => console.error('Failed to save session to Firestore', err));
    }

    const childName = child?.name || recordedSession.coverChildData?.name || this.lang.t('common.unknownChild');
    this.notifySessionRecorded(recordedSession, childName, previousSnapshot);
    return recordedSession;
  }

  /**
   * Records a Cover session for a brand-new extra child NOT added to the specialist's permanent Children list.
   */
  recordExtraCoverSession(
    specialistId: string,
    date: string,
    status: AttendanceStatus,
    coverChildData: CoverChildProfile,
    coveredSpecialistName: string,
    price?: number,
    notes?: string
  ): SessionRecord {
    const startVal = coverChildData.defaultStartTime?.trim() || '';
    const endVal = coverChildData.defaultEndTime?.trim() || '';
    const durVal = coverChildData.sessionDurationMinutes
      || calculateDurationMinutes(startVal, endVal);

    const effectivePrice = price !== undefined
      ? price
      : (coverChildData.sessionPrice && coverChildData.sessionPrice > 0
        ? coverChildData.sessionPrice
        : (this.settings().enablePriceCalculation && this.settings().defaultSessionPrice > 0
          ? this.settings().defaultSessionPrice
          : 0));

    const generatedChildId = 'cover-child-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);

    const recordedSession: SessionRecord = {
      id: 'sess-' + Date.now() + '-' + Math.floor(Math.random() * 10000),
      childId: generatedChildId,
      specialistId,
      date,
      status,
      price: effectivePrice,
      startTime: startVal,
      endTime: endVal,
      durationMinutes: durVal,
      isCover: true,
      coveredSpecialistName: coveredSpecialistName.trim(),
      coveredSpecialistId: '',
      coverChildData: {
        ...coverChildData,
        name: coverChildData.name.trim(),
        diagnosis: coverChildData.diagnosis?.trim() || '',
        guardianName: coverChildData.guardianName?.trim() || '',
        guardianPhone: coverChildData.guardianPhone?.trim() || '',
        notes: coverChildData.notes?.trim() || ''
      },
      notes: notes !== undefined ? notes.trim() : (coverChildData.notes?.trim() || ''),
      createdAt: getTodayString()
    };

    this.sessions.update(list => [...list, recordedSession]);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveSession(recordedSession)
        .catch(err => console.error('Failed to save extra cover session to Firestore', err));
    }

    this.notifySessionRecorded(recordedSession, recordedSession.coverChildData!.name, null);
    return recordedSession;
  }

  /**
   * Updates status on an existing session by sessionId (works for both regular and extra cover sessions).
   */
  updateSessionStatus(sessionId: string, status: AttendanceStatus): SessionRecord | undefined {
    const idx = this.sessions().findIndex(s => s.id === sessionId);
    if (idx === -1) return undefined;

    const previousSnapshot: SessionRecord = { ...this.sessions()[idx] };
    const updatedSession: SessionRecord = { ...previousSnapshot, status };
    const list = [...this.sessions()];
    list[idx] = updatedSession;
    this.sessions.set(list);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .saveSession(updatedSession)
        .catch(err => console.error('Failed to update session status in Firestore', err));
    }

    const childName = this.getSessionChildName(updatedSession);
    this.notifySessionRecorded(updatedSession, childName, previousSnapshot);
    return updatedSession;
  }

  private notifySessionRecorded(
    session: SessionRecord,
    childName: string,
    previousSnapshot: SessionRecord | null
  ): void {
    const coverText = session.isCover
      ? (this.lang.isArabic() ? ' (Cover)' : ' (Cover)')
      : '';
    const formattedDate = formatLocalizedDate(session.date, this.lang.lang());
    const undoFn = () => this.restoreSessionSnapshot(session.id, previousSnapshot);
    const undoLabel = this.lang.t('common.undoSession');

    if (session.status === 'attended') {
      this.toast.showSuccess(
        this.lang.t('toast.sessionRecordedAttend', { name: childName, cover: coverText, date: formattedDate }),
        'Attend',
        session.date,
        undoFn,
        undoLabel
      );
    } else if (session.status === 'cancelled') {
      this.toast.showInfo(
        this.lang.t('toast.sessionRecordedCancel', { name: childName, cover: coverText, date: formattedDate }),
        'Cancel',
        session.date,
        undoFn,
        undoLabel
      );
    } else {
      this.toast.showInfo(
        this.lang.t('toast.sessionRecordedNoShow', { name: childName, cover: coverText, date: formattedDate }),
        'No Show',
        session.date,
        undoFn,
        undoLabel
      );
    }
  }

  /**
   * Restores a session back to its exact previous state (or deletes it completely if newly created).
   * Reverts all derived counts, earnings, and monthly analytics automatically.
   */
  restoreSessionSnapshot(sessionId: string, previousSnapshot: SessionRecord | null): boolean {
    const exists = this.sessions().some(s => s.id === sessionId);
    if (!exists && !previousSnapshot) return false;

    if (previousSnapshot) {
      if (exists) {
        this.sessions.update(list =>
          list.map(s => (s.id === sessionId ? previousSnapshot : s))
        );
      } else {
        this.sessions.update(list => [...list, previousSnapshot]);
      }
      if (this.firebase.isEnabled && this.activeCloudUid) {
        this.firebase
          .saveSession(previousSnapshot)
          .catch(err => console.error('Failed to restore session snapshot in Firestore', err));
      }
    } else {
      this.sessions.update(list => list.filter(s => s.id !== sessionId));
      this.pruneKeyFromDayOrders(`session:${sessionId}`);
      if (this.firebase.isEnabled && this.activeCloudUid) {
        this.firebase
          .deleteSession(sessionId)
          .catch(err => console.error('Failed to delete undone session from Firestore', err));
        this.syncUserPrefsToCloud();
      }
    }

    this.persist();
    this.toast.showInfo(this.lang.t('toast.sessionUndone'));
    return true;
  }

  /**
   * Completely undoes/removes a recorded session by ID, reverting all calculations and analytics.
   */
  undoSession(sessionId: string): boolean {
    const existing = this.sessions().find(s => s.id === sessionId);
    if (!existing) return false;

    this.sessions.update(list => list.filter(s => s.id !== sessionId));
    this.pruneKeyFromDayOrders(`session:${sessionId}`);
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      this.firebase
        .deleteSession(sessionId)
        .catch(err => console.error('Failed to undo session in Firestore', err));
      this.syncUserPrefsToCloud();
    }
    this.toast.showInfo(this.lang.t('toast.sessionUndone'));
    return true;
  }

  removeAttendance(childId: string, date: string, specialistId?: string): boolean {
    const child = this.children().find(c => c.id === childId);
    const matches = (s: SessionRecord) =>
      s.childId === childId &&
      s.date === date &&
      (specialistId === undefined || s.specialistId === specialistId);

    const existing = this.sessions().find(matches);
    if (!existing) return false;

    const toDeleteIds = this.sessions().filter(matches).map(s => s.id);
    this.sessions.update(list => list.filter(s => !matches(s)));
    for (const delId of toDeleteIds) {
      this.pruneKeyFromDayOrders(`session:${delId}`);
    }
    this.persist();
    if (this.firebase.isEnabled && this.activeCloudUid) {
      for (const delId of toDeleteIds) {
        this.firebase
          .deleteSession(delId)
          .catch(err => console.error('Failed to delete session from Firestore', err));
      }
      this.syncUserPrefsToCloud();
    }

    const childName = child?.name || existing.coverChildData?.name || this.lang.t('common.unknownChild');
    this.toast.showInfo(this.lang.t('toast.attendanceCleared', { name: childName }));
    return true;
  }

  deleteSession(sessionId: string): void {
    this.undoSession(sessionId);
  }

  // Settings & Session Calculation Toggle
  setPriceCalculationEnabled(enabled: boolean): void {
    this.settings.update(s => ({ ...s, enablePriceCalculation: enabled }));
    this.persist();
    this.syncUserPrefsToCloud();
    if (enabled) {
      this.toast.showSuccess(this.lang.t('toast.pricingEnabled'));
    } else {
      this.toast.showInfo(this.lang.t('toast.pricingDisabled'));
    }
  }

  setDefaultSessionPrice(price: number | null | undefined): void {
    const num = Number(price);
    const validPrice = isNaN(num) || num < 0 ? 0 : num;
    this.settings.update(s => ({ ...s, defaultSessionPrice: validPrice }));
    this.persist();
    this.syncUserPrefsToCloud();
  }

  // Computed queries & helpers
  getChildById(id: string): Child | undefined {
    return this.children().find(c => c.id === id);
  }

  getSessionChildName(session: SessionRecord): string {
    const permanent = this.getChildById(session.childId);
    if (permanent) return permanent.name;
    if (session.coverChildData?.name) return session.coverChildData.name;
    return this.lang.t('common.unknownChild');
  }

  getSessionEffectivePrice(session: SessionRecord): number {
    if (!isBillableSessionStatus(session.status)) return 0;
    if (session.price !== undefined && session.price !== null && session.price > 0) {
      return session.price;
    }
    const permanent = this.getChildById(session.childId);
    if (permanent?.sessionPrice && permanent.sessionPrice > 0) {
      return permanent.sessionPrice;
    }
    if (session.coverChildData?.sessionPrice && session.coverChildData.sessionPrice > 0) {
      return session.coverChildData.sessionPrice;
    }
    return this.settings().enablePriceCalculation ? (this.settings().defaultSessionPrice || 0) : 0;
  }

  getSpecialistById(id: string): Specialist | undefined {
    return this.specialists().find(s => s.id === id);
  }

  getSessionForChildAndDate(childId: string, date: string, specialistId?: string): SessionRecord | undefined {
    return this.sessions().find(
      s => s.childId === childId && s.date === date && (specialistId === undefined || s.specialistId === specialistId)
    );
  }

  getTodaySessionForChild(childId: string): SessionRecord | undefined {
    return this.getSessionForChildAndDate(childId, getTodayString());
  }

  getSessionsForChild(childId: string): SessionRecord[] {
    return this.sessions()
      .filter(s => s.childId === childId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  getSessionsForDate(date: string): SessionRecord[] {
    return this.sessions().filter(s => s.date === date);
  }

  // System stats computation
  readonly totalChildrenCount = computed(() => this.children().length);

  readonly totalAttendedSessions = computed(() =>
    this.sessions().filter(s => s.status === 'attended').length
  );

  readonly todaySessions = computed(() => {
    const today = getTodayString();
    return this.sessions().filter(s => s.date === today && s.status === 'attended');
  });

  readonly totalBillableSessions = computed(() =>
    this.sessions().filter(s => isBillableSessionStatus(s.status)).length
  );

  readonly totalCalculatedEarnings = computed(() => {
    return this.sessions().reduce((sum, s) => sum + this.getSessionEffectivePrice(s), 0);
  });
}
