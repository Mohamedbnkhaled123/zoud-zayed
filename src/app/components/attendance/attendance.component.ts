import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { AttendanceStatus, Child, SessionRecord, isBillableSessionStatus } from '../../models';
import {
  CANONICAL_WEEK_DAYS,
  translateWeekDay,
  getMonthNames,
  getShortWeekDays,
  formatLocalizedDate,
  formatLocalizedTime12Hour,
  formatLocalizedCurrency,
  getTodayString,
  formatDateKey,
  getDayNameFromDateKey,
  calculateDurationMinutes,
  formatSessionTiming,
  computeEffectiveEndTime,
  calculateFreeTimeGap,
  FreeTimeGap
} from '../../utils/arabic-utils';

interface CalendarDay {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  attendedCount: number;
  cancelledCount: number;
  absentCount: number;
  coverCount: number;
}

export interface DailyScheduleItem {
  key: string; // 'child:<id>' or 'session:<id>'
  childId: string;
  name: string;
  age: number;
  diagnosis: string;
  guardianName?: string;
  guardianPhone?: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  price?: number;
  notes?: string;
  isCover: boolean;
  isExtraCoverChild: boolean;
  coveredSpecialistName?: string;
  child?: Child;
  session?: SessionRecord;
}

@Component({
  selector: 'app-attendance',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.scss'
})
export class AttendanceComponent {
  readonly dataService = inject(DataService);
  readonly authService = inject(AuthService);
  readonly toast = inject(ToastService);
  readonly lang = inject(LanguageService);

  readonly WEEK_DAYS = [...CANONICAL_WEEK_DAYS];

  readonly selectedDate = signal<string>(getTodayString());
  readonly currentMonth = signal<Date>(new Date());

  readonly selectedDateDayName = computed(() => getDayNameFromDateKey(this.selectedDate()));
  readonly localizedSelectedDayName = computed(() =>
    translateWeekDay(this.selectedDateDayName(), this.lang.lang())
  );

  // Pricing
  readonly isPriceCalculationEnabled = computed(() => this.dataService.settings().enablePriceCalculation);
  readonly sessionPrice = computed(() => this.dataService.settings().defaultSessionPrice);

  // Cover Modal State
  showCoverModal = signal<boolean>(false);
  coverMode = signal<'existing' | 'new-child'>('existing');
  coverDate = signal<string>(getTodayString());
  coverChildId = signal<string>('');
  coverColleagueName = signal<string>('');
  coverStatus = signal<AttendanceStatus>('attended');
  coverPrice = signal<number | null>(null);
  coverStartTime = signal<string>('');
  coverEndTime = signal<string>('');
  coverDurationMinutes = signal<number | null>(null);
  coverNotes = signal<string>('');

  // Extra Cover Child form fields (same schema as Add Child form)
  coverNewName = signal<string>('');
  coverNewAge = signal<number | null>(null);
  coverNewDiagnosis = signal<string>('');
  coverNewGuardianName = signal<string>('');
  coverNewGuardianPhone = signal<string>('');
  coverNewScheduleDays = signal<string[]>([]);

  // Month & weekday labels (bilingual)
  readonly shortWeekDays = computed(() => getShortWeekDays(this.lang.lang()));

  readonly currentMonthName = computed(() => {
    const names = getMonthNames(this.lang.lang());
    return names[this.currentMonth().getMonth()];
  });

  readonly currentYear = computed(() => this.currentMonth().getFullYear());

  readonly formattedSelectedDate = computed(() =>
    formatLocalizedDate(this.selectedDate(), this.lang.lang())
  );

  readonly isTodaySelected = computed(() => this.selectedDate() === getTodayString());

  // All children across center for selecting an existing child in Cover modal
  readonly allChildren = computed(() => this.dataService.children());

  // Logged-in user's permanent children, sorted by manual sortOrder
  readonly myChildren = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    return this.dataService
      .children()
      .filter(c => c.specialistId === user.id)
      .sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
  });

  // Sessions for the logged-in user on selected date (regular + cover)
  readonly selectedDateSessions = computed<SessionRecord[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    return this.dataService
      .getSessionsForDate(this.selectedDate())
      .filter(s => s.specialistId === user.id);
  });

  readonly selectedDateAttendedCount = computed(() =>
    this.selectedDateSessions().filter(s => s.status === 'attended').length
  );

  readonly selectedDateCancelledCount = computed(() =>
    this.selectedDateSessions().filter(s => s.status === 'cancelled').length
  );

  readonly selectedDateAbsentCount = computed(() =>
    this.selectedDateSessions().filter(s => s.status === 'absent').length
  );

  readonly selectedDateBillableCount = computed(() =>
    this.selectedDateSessions().filter(s => isBillableSessionStatus(s.status)).length
  );

  readonly selectedDateCoverCount = computed(() =>
    this.selectedDateSessions().filter(s => s.isCover).length
  );

  /**
   * Unified daily schedule for the selected date:
   * - Automatically includes all of the specialist's children scheduled on selectedDateDayName()
   * - Includes any recorded sessions on selectedDate() (including Cover sessions & extra cover children)
   * - Respects manual Up/Down order saved for the day or global child sortOrder
   */
  readonly dailyScheduleItems = computed<DailyScheduleItem[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];

    const dayName = this.selectedDateDayName();
    const dateKey = this.selectedDate();
    const sessionsOnDate = this.selectedDateSessions();
    const sessionByChildId = new Map<string, SessionRecord>();
    for (const s of sessionsOnDate) {
      sessionByChildId.set(s.childId, s);
    }

    const items: DailyScheduleItem[] = [];
    const addedChildIds = new Set<string>();

    // 1. Specialist's children scheduled for this day of week
    const scheduledChildren = this.myChildren().filter(
      c => c.scheduleDays && c.scheduleDays.includes(dayName)
    );

    for (const child of scheduledChildren) {
      const session = sessionByChildId.get(child.id);
      addedChildIds.add(child.id);
      items.push({
        key: `child:${child.id}`,
        childId: child.id,
        name: child.name,
        age: child.age,
        diagnosis: child.diagnosis,
        guardianName: child.guardianName,
        guardianPhone: child.guardianPhone,
        startTime: session?.startTime || child.defaultStartTime,
        endTime: session?.endTime || child.defaultEndTime,
        durationMinutes: session?.durationMinutes ?? child.sessionDurationMinutes,
        price: (session?.price && session.price > 0) ? session.price : child.sessionPrice,
        notes: session?.notes || child.notes,
        isCover: !!session?.isCover,
        isExtraCoverChild: false,
        coveredSpecialistName: session?.coveredSpecialistName,
        child,
        session
      });
    }

    // 2. Any recorded sessions on this date not already included (e.g. Cover sessions, extra cover children, or off-schedule recorded children)
    for (const session of sessionsOnDate) {
      if (addedChildIds.has(session.childId)) continue;
      addedChildIds.add(session.childId);

      const permChild = this.dataService.getChildById(session.childId);
      const isOwnPermanent = permChild && permChild.specialistId === user.id;
      const profile = permChild || session.coverChildData;

      items.push({
        key: isOwnPermanent ? `child:${permChild.id}` : `session:${session.id}`,
        childId: session.childId,
        name: profile?.name || this.lang.t('common.unknownChild'),
        age: profile?.age || 0,
        diagnosis: profile?.diagnosis || '',
        guardianName: profile?.guardianName,
        guardianPhone: profile?.guardianPhone,
        startTime: session.startTime || profile?.defaultStartTime,
        endTime: session.endTime || profile?.defaultEndTime,
        durationMinutes: session.durationMinutes ?? profile?.sessionDurationMinutes,
        price: (session.price && session.price > 0) ? session.price : profile?.sessionPrice,
        notes: session.notes || profile?.notes,
        isCover: !!session.isCover,
        isExtraCoverChild: !!session.coverChildData,
        coveredSpecialistName: session.coveredSpecialistName,
        child: permChild,
        session
      });
    }

    // Apply saved day-specific manual order if present
    const savedOrder = this.dataService.dayItemOrders()[dateKey];
    if (savedOrder && savedOrder.length > 0) {
      const orderIndex = new Map<string, number>();
      savedOrder.forEach((k, i) => orderIndex.set(k, i));
      items.sort((a, b) => {
        const ai = orderIndex.has(a.key) ? orderIndex.get(a.key)! : Number.MAX_SAFE_INTEGER;
        const bi = orderIndex.has(b.key) ? orderIndex.get(b.key)! : Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        return 0;
      });
    }

    return items;
  });

  /**
   * Specialist's children who have NO scheduleDays configured yet and are not yet recorded today.
   * Shown subtly below the main schedule so they remain accessible for attendance recording.
   */
  readonly unscheduledChildren = computed<Child[]>(() => {
    const recordedIds = new Set(this.selectedDateSessions().map(s => s.childId));
    return this.myChildren().filter(
      c => (!c.scheduleDays || c.scheduleDays.length === 0) && !recordedIds.has(c.id)
    );
  });

  /**
   * Calculates the free-time gap between item at `index` and item at `index + 1` in `dailyScheduleItems`.
   */
  getFreeTimeGapAfter(index: number): FreeTimeGap | null {
    const items = this.dailyScheduleItems();
    if (index < 0 || index >= items.length - 1) return null;

    const current = items[index];
    const next = items[index + 1];

    const prevEnd = computeEffectiveEndTime(
      current.startTime,
      current.endTime,
      current.durationMinutes
    );
    const nextStart = next.startTime;

    return calculateFreeTimeGap(prevEnd, nextStart, current.startTime);
  }

  formatGapRange(gap: FreeTimeGap): string {
    const start = formatLocalizedTime12Hour(gap.startTime, this.lang.lang());
    const end = formatLocalizedTime12Hour(gap.endTime, this.lang.lang());
    return this.lang.t('days.freeTimeRange', { start, end });
  }

  moveItem(item: DailyScheduleItem, direction: 'up' | 'down'): void {
    const visibleKeys = this.dailyScheduleItems().map(i => i.key);
    this.dataService.reorderDayItem(this.selectedDate(), item.key, direction, visibleKeys);
  }

  // Calendar matrix
  readonly calendarDays = computed<CalendarDay[]>(() => {
    const year = this.currentMonth().getFullYear();
    const month = this.currentMonth().getMonth();
    const todayStr = getTodayString();
    const selected = this.selectedDate();

    const firstDay = new Date(year, month, 1);
    const startDayIndex = firstDay.getDay();

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: CalendarDay[] = [];
    const user = this.authService.currentUser();
    const specId = user ? user.id : '';

    const buildDay = (date: Date, isCurrentMonth: boolean): CalendarDay => {
      const dateStr = formatDateKey(date);
      const sessions = specId
        ? this.dataService.getSessionsForDate(dateStr).filter(s => s.specialistId === specId)
        : [];
      return {
        dateStr,
        dayNumber: date.getDate(),
        isCurrentMonth,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selected,
        attendedCount: sessions.filter(s => s.status === 'attended').length,
        cancelledCount: sessions.filter(s => s.status === 'cancelled').length,
        absentCount: sessions.filter(s => s.status === 'absent').length,
        coverCount: sessions.filter(s => s.isCover).length
      };
    };

    for (let i = startDayIndex - 1; i >= 0; i--) {
      days.push(buildDay(new Date(year, month - 1, daysInPrevMonth - i), false));
    }
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      days.push(buildDay(new Date(year, month, dayNum), true));
    }
    const remainingCells = 42 - days.length;
    for (let dayNum = 1; dayNum <= remainingCells; dayNum++) {
      days.push(buildDay(new Date(year, month + 1, dayNum), false));
    }

    return days;
  });

  // Navigation
  prevMonth(): void {
    const cur = this.currentMonth();
    this.currentMonth.set(new Date(cur.getFullYear(), cur.getMonth() - 1, 1));
  }

  nextMonth(): void {
    const cur = this.currentMonth();
    this.currentMonth.set(new Date(cur.getFullYear(), cur.getMonth() + 1, 1));
  }

  shiftSelectedDay(offsetDays: number): void {
    const [y, m, d] = this.selectedDate().split('-').map(Number);
    const next = new Date(y, m - 1, d + offsetDays);
    this.selectDate(formatDateKey(next));
  }

  goToToday(): void {
    const today = getTodayString();
    this.selectedDate.set(today);
    this.currentMonth.set(new Date());
  }

  goToYesterday(): void {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const dateStr = formatDateKey(d);
    this.selectedDate.set(dateStr);
    this.currentMonth.set(new Date(d.getFullYear(), d.getMonth(), 1));
  }

  selectDate(dateStr: string): void {
    if (!dateStr) return;
    this.selectedDate.set(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (!isNaN(y) && !isNaN(m)) {
      this.currentMonth.set(new Date(y, m - 1, 1));
    }
  }

  // Attendance Actions (Exclusive to Days Log)
  markItemAttendance(item: DailyScheduleItem, status: AttendanceStatus): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }

    // If session already exists with the same status -> undo/clear it
    if (item.session && item.session.status === status) {
      this.dataService.undoSession(item.session.id);
      return;
    }

    // If it's an extra cover child session or existing session -> update status preserving cover metadata
    if (item.session) {
      this.dataService.updateSessionStatus(item.session.id, status);
      return;
    }

    const price = item.price && item.price > 0 ? item.price : undefined;
    this.dataService.recordAttendance(
      item.childId,
      user.id,
      this.selectedDate(),
      status,
      price
    );
  }

  markChildAttendance(child: Child, status: AttendanceStatus): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }
    const price = child.sessionPrice && child.sessionPrice > 0 ? child.sessionPrice : undefined;
    this.dataService.recordAttendance(
      child.id,
      user.id,
      this.selectedDate(),
      status,
      price
    );
  }

  undoRecordedSession(sessionId: string): void {
    this.dataService.undoSession(sessionId);
  }

  // Formatting Helpers
  formatTiming(start?: string | null, end?: string | null, dur?: number | null): string {
    return formatSessionTiming(start, end, dur, this.lang.lang());
  }

  formatPrice(amount: number): string {
    return formatLocalizedCurrency(amount, this.lang.lang());
  }

  translateDay(day: string): string {
    return translateWeekDay(day, this.lang.lang());
  }

  // Cover Modal Handlers
  openCoverModal(): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }
    this.coverMode.set('existing');
    this.coverDate.set(this.selectedDate());
    this.coverChildId.set('');
    this.coverColleagueName.set('');
    this.coverStatus.set('attended');
    this.coverPrice.set(this.sessionPrice() > 0 ? this.sessionPrice() : null);
    this.coverStartTime.set('');
    this.coverEndTime.set('');
    this.coverDurationMinutes.set(null);
    this.coverNotes.set('');

    this.coverNewName.set('');
    this.coverNewAge.set(null);
    this.coverNewDiagnosis.set('');
    this.coverNewGuardianName.set('');
    this.coverNewGuardianPhone.set('');
    this.coverNewScheduleDays.set([]);

    this.showCoverModal.set(true);
  }

  closeCoverModal(): void {
    this.showCoverModal.set(false);
  }

  setCoverMode(mode: 'existing' | 'new-child'): void {
    if (this.coverMode() === mode) return;
    if (mode === 'new-child' && this.coverChildId()) {
      this.coverChildId.set('');
      this.coverColleagueName.set('');
      this.coverPrice.set(this.sessionPrice() > 0 ? this.sessionPrice() : null);
      this.coverStartTime.set('');
      this.coverEndTime.set('');
      this.coverDurationMinutes.set(null);
    }
    this.coverMode.set(mode);
  }

  toggleCoverNewScheduleDay(day: string): void {
    const cur = this.coverNewScheduleDays();
    if (cur.includes(day)) {
      this.coverNewScheduleDays.set(cur.filter(d => d !== day));
    } else {
      this.coverNewScheduleDays.set([...cur, day]);
    }
  }

  onCoverStartTimeChange(val: string): void {
    this.coverStartTime.set(val);
    const end = this.coverEndTime();
    if (val && end) {
      const dur = calculateDurationMinutes(val, end);
      if (dur) this.coverDurationMinutes.set(dur);
    }
  }

  onCoverEndTimeChange(val: string): void {
    this.coverEndTime.set(val);
    const start = this.coverStartTime();
    if (start && val) {
      const dur = calculateDurationMinutes(start, val);
      if (dur) this.coverDurationMinutes.set(dur);
    }
  }

  onCoverDurationChange(val: unknown): void {
    const num = val === '' || val === null ? null : Number(val);
    this.coverDurationMinutes.set(num && !isNaN(num) && num > 0 ? num : null);
  }

  onCoverChildSelect(childId: string): void {
    this.coverChildId.set(childId);
    // Reset child-derived fields first so switching children never leaks stale values
    this.coverPrice.set(this.sessionPrice() > 0 ? this.sessionPrice() : null);
    this.coverStartTime.set('');
    this.coverEndTime.set('');
    this.coverDurationMinutes.set(null);
    this.coverColleagueName.set('');

    const ch = this.dataService.getChildById(childId);
    if (ch) {
      if (ch.sessionPrice && ch.sessionPrice > 0) {
        this.coverPrice.set(ch.sessionPrice);
      }
      if (ch.defaultStartTime) {
        this.coverStartTime.set(ch.defaultStartTime);
      }
      if (ch.defaultEndTime) {
        this.coverEndTime.set(ch.defaultEndTime);
      }
      if (ch.sessionDurationMinutes) {
        this.coverDurationMinutes.set(ch.sessionDurationMinutes);
      }
      const ownerSpec = this.dataService.getSpecialistById(ch.specialistId);
      if (ownerSpec) {
        this.coverColleagueName.set(ownerSpec.name);
      }
    }
  }

  saveCoverSession(): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }

    const date = this.coverDate().trim();
    if (!date) {
      this.toast.showError(this.lang.t('toast.coverDateRequired'));
      return;
    }

    const colleague = this.coverColleagueName().trim();
    const status = this.coverStatus();
    const rawPrice = this.coverPrice();
    let priceVal: number | undefined = undefined;
    if (rawPrice !== null && rawPrice !== undefined && String(rawPrice).trim() !== '') {
      const parsed = Number(rawPrice);
      if (isNaN(parsed) || parsed < 0) {
        this.toast.showError(this.lang.t('toast.invalidPrice'));
        return;
      }
      priceVal = parsed;
    }
    const startVal = this.coverStartTime().trim() || undefined;
    const endVal = this.coverEndTime().trim() || undefined;
    const durVal = this.coverDurationMinutes() !== null && this.coverDurationMinutes() !== undefined && Number(this.coverDurationMinutes()) > 0
      ? Number(this.coverDurationMinutes())
      : undefined;

    if (this.coverMode() === 'new-child') {
      const name = this.coverNewName().trim();
      if (!name) {
        this.toast.showError(this.lang.t('toast.childNameRequired'));
        return;
      }

      this.dataService.recordExtraCoverSession(
        user.id,
        date,
        status,
        {
          name,
          age: Number(this.coverNewAge()) || 0,
          diagnosis: this.coverNewDiagnosis().trim(),
          guardianName: this.coverNewGuardianName().trim(),
          guardianPhone: this.coverNewGuardianPhone().trim(),
          sessionPrice: priceVal !== undefined && priceVal > 0 ? priceVal : undefined,
          scheduleDays: this.coverNewScheduleDays(),
          defaultStartTime: startVal,
          defaultEndTime: endVal,
          sessionDurationMinutes: durVal,
          notes: this.coverNotes().trim()
        },
        colleague,
        priceVal,
        this.coverNotes().trim()
      );
    } else {
      const cId = this.coverChildId();
      if (!cId) {
        this.toast.showError(this.lang.t('toast.coverChildRequired'));
        return;
      }

      const existingChild = this.dataService.getChildById(cId);
      this.dataService.recordAttendance(
        cId,
        user.id,
        date,
        status,
        priceVal,
        this.coverNotes().trim(),
        true,
        colleague,
        existingChild?.specialistId,
        startVal,
        endVal,
        durVal
      );
    }

    // Navigate to the chosen cover date so the specialist sees the recorded session immediately
    if (date !== this.selectedDate()) {
      this.selectDate(date);
    }

    this.closeCoverModal();
  }
}
