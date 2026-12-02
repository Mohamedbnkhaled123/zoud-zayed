import { Injectable, signal, computed, inject } from '@angular/core';
import {
  Specialist,
  Child,
  CoverChildProfile,
  SessionRecord,
  SystemSettings,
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

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);

  private readonly SPECIALISTS_KEY = 'zowad_specialists_v1';
  private readonly CHILDREN_KEY = 'zowad_children_v1';
  private readonly SESSIONS_KEY = 'zowad_sessions_v1';
  private readonly SETTINGS_KEY = 'zowad_settings_v1';
  private readonly DAY_ORDERS_KEY = 'zowad_day_orders_v1';

  // State Signals - Empty by default (No hardcoded dummy data)
  readonly specialists = signal<Specialist[]>([]);
  readonly children = signal<Child[]>([]);
  readonly sessions = signal<SessionRecord[]>([]);
  readonly dayItemOrders = signal<Record<string, string[]>>({});
  readonly settings = signal<SystemSettings>({
    enablePriceCalculation: false,
    defaultSessionPrice: 0,
    theme: 'light'
  });

  constructor() {
    this.loadFromStorage();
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
      localStorage.setItem(this.SPECIALISTS_KEY, JSON.stringify(this.specialists()));
      localStorage.setItem(this.CHILDREN_KEY, JSON.stringify(this.children()));
      localStorage.setItem(this.SESSIONS_KEY, JSON.stringify(this.sessions()));
      localStorage.setItem(this.SETTINGS_KEY, JSON.stringify(this.settings()));
      localStorage.setItem(this.DAY_ORDERS_KEY, JSON.stringify(this.dayItemOrders()));
    } catch (e) {
      console.error('Failed to save to localStorage', e);
    }
  }

  // Specialist Actions
  addSpecialist(name: string, specialty: string, phone: string, createdAt?: string): Specialist {
    const newSpecialist: Specialist = {
      id: 'spec-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      name: name.trim(),
      specialty: specialty.trim(),
      phone: phone.trim(),
      password: '',
      isPasswordSet: false,
      createdAt: createdAt && createdAt.trim() ? createdAt.trim() : getTodayString()
    };

    this.specialists.update(list => [...list, newSpecialist]);
    this.persist();
    this.toast.showSuccess(this.lang.t('toast.specialistAdded', { name: newSpecialist.name }));
    return newSpecialist;
  }

  updateSpecialist(updated: Specialist): void {
    this.specialists.update(list => list.map(s => (s.id === updated.id ? updated : s)));
    this.persist();
    this.toast.showSuccess(this.lang.t('toast.updated'));
  }

  deleteSpecialist(id: string): void {
    const spec = this.specialists().find(s => s.id === id);
    if (!spec) return;

    this.specialists.update(list => list.filter(s => s.id !== id));
    this.persist();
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
    this.toast.showSuccess(this.lang.t('toast.childrenAdded', { count: newChildren.length }));
    return newChildren;
  }

  updateChild(updated: Child): void {
    this.children.update(list => list.map(c => (c.id === updated.id ? updated : c)));
    this.persist();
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

    this.children.update(list => list.filter(c => c.id !== id));
    this.sessions.update(list => list.filter(s => s.childId !== id));
    this.pruneKeyFromDayOrders(`child:${id}`);
    this.persist();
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
    } else {
      this.persist();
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
    } else {
      this.sessions.update(list => list.filter(s => s.id !== sessionId));
      this.pruneKeyFromDayOrders(`session:${sessionId}`);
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

    this.sessions.update(list => list.filter(s => !matches(s)));
    this.pruneKeyFromDayOrders(`session:${existing.id}`);
    this.persist();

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
