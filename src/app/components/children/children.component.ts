import { Component, DestroyRef, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Child, SessionRecord, isBillableSessionStatus } from '../../models';
import {
  CANONICAL_WEEK_DAYS,
  translateWeekDay,
  formatLocalizedDate,
  formatLocalizedCurrency,
  getArabicDayName,
  getTodayString,
  calculateDurationMinutes,
  formatSessionTiming
} from '../../utils/arabic-utils';

@Component({
  selector: 'app-children',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './children.component.html',
  styleUrl: './children.component.scss'
})
export class ChildrenComponent {
  readonly dataService = inject(DataService);
  readonly authService = inject(AuthService);
  readonly toast = inject(ToastService);
  readonly lang = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly WEEK_DAYS = [...CANONICAL_WEEK_DAYS];

  // Day-based auto classification (defaults automatically to today's canonical day)
  readonly todayDayName = signal<string>(getArabicDayName());
  readonly selectedDayFilter = signal<string>(getArabicDayName());

  // Search & Filter
  readonly searchQuery = signal<string>('');
  readonly selectedDiagnosisFilter = signal<string>('all');

  constructor() {
    const timer = setInterval(() => {
      const currentDay = getArabicDayName();
      const prevToday = this.todayDayName();
      if (currentDay !== prevToday) {
        this.todayDayName.set(currentDay);
        if (this.selectedDayFilter() === prevToday) {
          this.selectedDayFilter.set(currentDay);
        }
      }
    }, 60_000);

    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  // Pricing option toggle
  readonly isPriceCalculationEnabled = computed(() => this.dataService.settings().enablePriceCalculation);
  readonly sessionPrice = computed(() => this.dataService.settings().defaultSessionPrice);

  togglePriceCalculation(): void {
    const nextState = !this.isPriceCalculationEnabled();
    this.dataService.setPriceCalculationEnabled(nextState);
  }

  updateChildPrice(child: Child, newPrice: unknown): void {
    const parsed = newPrice === '' || newPrice === null ? undefined : Number(newPrice);
    const validPrice = parsed !== undefined && !isNaN(parsed) && parsed >= 0 ? parsed : undefined;
    const updated: Child = {
      ...child,
      sessionPrice: validPrice
    };
    this.dataService.updateChild(updated);
  }

  getChildEffectivePrice(child: Child): number {
    if (child.sessionPrice !== undefined && child.sessionPrice !== null && child.sessionPrice > 0) {
      return child.sessionPrice;
    }
    return this.sessionPrice() || 0;
  }

  // Single Child Modal / Form state
  showChildModal = signal<boolean>(false);
  isEditing = signal<boolean>(false);
  editingChildId = signal<string>('');

  // Form Fields
  childName = signal<string>('');
  childAge = signal<number | null>(null);
  childDiagnosis = signal<string>('');
  guardianName = signal<string>('');
  guardianPhone = signal<string>('');
  childSpecialistId = signal<string>('');
  childSessionPrice = signal<number | null>(null);
  childScheduleDays = signal<string[]>([]);
  childStartTime = signal<string>('');
  childEndTime = signal<string>('');
  childDurationMinutes = signal<number | null>(null);
  childNotes = signal<string>('');

  // Child history view modal
  selectedChildForHistory = signal<Child | null>(null);

  // Only children belonging to the logged-in user, sorted by manual sortOrder
  readonly myChildren = computed(() => {
    const user = this.authService.currentUser();
    if (!user) {
      return [];
    }
    return this.dataService
      .children()
      .filter(c => c.specialistId === user.id)
      .sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
  });

  readonly availableDiagnoses = computed(() => {
    const set = new Set<string>();
    for (const c of this.myChildren()) {
      const diag = c.diagnosis?.trim();
      if (diag) set.add(diag);
    }
    return Array.from(set);
  });

  readonly filteredChildren = computed(() => {
    let list = this.myChildren();
    const dayFilter = this.selectedDayFilter();
    const query = this.searchQuery().trim().toLowerCase();
    const diagFilter = this.selectedDiagnosisFilter();

    if (dayFilter !== 'all') {
      list = list.filter(c => c.scheduleDays && c.scheduleDays.includes(dayFilter));
    }

    if (query) {
      list = list.filter(c =>
        c.name.toLowerCase().includes(query) ||
        (c.diagnosis && c.diagnosis.toLowerCase().includes(query)) ||
        (c.guardianName && c.guardianName.toLowerCase().includes(query)) ||
        (c.guardianPhone && c.guardianPhone.includes(query))
      );
    }

    if (diagFilter !== 'all') {
      list = list.filter(c => c.diagnosis?.trim() === diagFilter);
    }

    return list;
  });

  // Manual Up/Down Reordering (No Drag & Drop)
  moveChild(child: Child, direction: 'up' | 'down'): void {
    const visibleIds = this.filteredChildren().map(c => c.id);
    this.dataService.reorderChild(child.id, direction, visibleIds);
  }

  selectDayFilter(day: string): void {
    this.selectedDayFilter.set(day);
  }

  translateDay(day: string): string {
    return translateWeekDay(day, this.lang.lang());
  }

  getDayCount(day: string): number {
    const children = this.myChildren();
    if (day === 'all') {
      return children.length;
    }
    return children.filter(c => c.scheduleDays && c.scheduleDays.includes(day)).length;
  }

  toggleScheduleDay(day: string): void {
    const cur = this.childScheduleDays();
    if (cur.includes(day)) {
      this.childScheduleDays.set(cur.filter(d => d !== day));
    } else {
      this.childScheduleDays.set([...cur, day]);
    }
  }

  async migrateLegacyData(): Promise<void> {
    const user = this.authService.currentUser();
    if (!user || !user.isActive) return;
    await this.dataService.migrateLegacyLocalDataToCloud(user.id);
  }

  openAddModal(): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }

    this.isEditing.set(false);
    this.editingChildId.set('');
    this.childName.set('');
    this.childAge.set(null);
    this.childDiagnosis.set('');
    this.guardianName.set('');
    this.guardianPhone.set('');
    this.childSessionPrice.set(null);
    const activeDay = this.selectedDayFilter();
    this.childScheduleDays.set(activeDay !== 'all' ? [activeDay] : []);
    this.childStartTime.set('');
    this.childEndTime.set('');
    this.childDurationMinutes.set(null);
    this.childNotes.set('');
    this.childSpecialistId.set(user.id);

    this.showChildModal.set(true);
  }

  closeModal(): void {
    this.showChildModal.set(false);
  }

  onStartTimeChange(val: string): void {
    this.childStartTime.set(val);
    const end = this.childEndTime();
    if (val && end) {
      const dur = calculateDurationMinutes(val, end);
      if (dur) this.childDurationMinutes.set(dur);
    }
  }

  onEndTimeChange(val: string): void {
    this.childEndTime.set(val);
    const start = this.childStartTime();
    if (start && val) {
      const dur = calculateDurationMinutes(start, val);
      if (dur) this.childDurationMinutes.set(dur);
    }
  }

  onDurationChange(val: unknown): void {
    const num = val === '' || val === null ? null : Number(val);
    this.childDurationMinutes.set(num && !isNaN(num) && num > 0 ? num : null);
  }

  getSessionTimingFormatted(start?: string | null, end?: string | null, dur?: number | null): string {
    return formatSessionTiming(start, end, dur, this.lang.lang());
  }

  formatCurrencyAmount(amount: number): string {
    return formatLocalizedCurrency(amount, this.lang.lang());
  }

  saveChild(): void {
    const user = this.authService.currentUser();
    if (!user) {
      this.toast.showError(this.lang.t('toast.loginFirst'));
      return;
    }

    if (!this.childName().trim()) {
      this.toast.showError(this.lang.t('toast.childNameRequired'));
      return;
    }

    const ageVal = Number(this.childAge()) || 0;
    const priceVal = this.childSessionPrice() !== null && this.childSessionPrice() !== undefined
      ? Number(this.childSessionPrice())
      : undefined;

    const durVal = this.childDurationMinutes() !== null && this.childDurationMinutes() !== undefined && Number(this.childDurationMinutes()) > 0
      ? Number(this.childDurationMinutes())
      : undefined;

    const startVal = this.childStartTime().trim() || undefined;
    const endVal = this.childEndTime().trim() || undefined;

    if (this.isEditing()) {
      const existing = this.dataService.getChildById(this.editingChildId());
      if (!existing || existing.specialistId !== user.id) {
        this.toast.showError(this.lang.t('toast.unauthorized'));
        return;
      }
      const updated: Child = {
        id: this.editingChildId(),
        name: this.childName().trim(),
        age: ageVal,
        diagnosis: this.childDiagnosis().trim(),
        guardianName: this.guardianName().trim(),
        guardianPhone: this.guardianPhone().trim(),
        specialistId: user.id,
        sessionPrice: priceVal,
        scheduleDays: this.childScheduleDays(),
        sessionDurationMinutes: durVal,
        defaultStartTime: startVal,
        defaultEndTime: endVal,
        notes: this.childNotes().trim(),
        sortOrder: existing.sortOrder,
        createdAt: existing.createdAt || getTodayString()
      };
      this.dataService.updateChild(updated);
    } else {
      this.dataService.addChild({
        name: this.childName().trim(),
        age: ageVal,
        diagnosis: this.childDiagnosis().trim(),
        guardianName: this.guardianName().trim(),
        guardianPhone: this.guardianPhone().trim(),
        specialistId: user.id,
        sessionPrice: priceVal,
        scheduleDays: this.childScheduleDays(),
        sessionDurationMinutes: durVal,
        defaultStartTime: startVal,
        defaultEndTime: endVal,
        notes: this.childNotes().trim()
      });
    }

    this.closeModal();
  }

  deleteChild(child: Child): void {
    const user = this.authService.currentUser();
    if (!user || child.specialistId !== user.id) {
      this.toast.showError(this.lang.t('toast.unauthorized'));
      return;
    }
    if (confirm(this.lang.t('children.confirmDelete', { name: child.name }))) {
      this.dataService.deleteChild(child.id);
    }
  }

  openEditModal(child: Child): void {
    const user = this.authService.currentUser();
    if (!user || child.specialistId !== user.id) {
      this.toast.showError(this.lang.t('toast.unauthorized'));
      return;
    }
    this.isEditing.set(true);
    this.editingChildId.set(child.id);
    this.childName.set(child.name);
    this.childAge.set(child.age || null);
    this.childDiagnosis.set(child.diagnosis || '');
    this.guardianName.set(child.guardianName || '');
    this.guardianPhone.set(child.guardianPhone || '');
    this.childSpecialistId.set(user.id);
    this.childSessionPrice.set(child.sessionPrice || null);
    this.childScheduleDays.set(child.scheduleDays || []);
    this.childStartTime.set(child.defaultStartTime || '');
    this.childEndTime.set(child.defaultEndTime || '');
    this.childDurationMinutes.set(child.sessionDurationMinutes || null);
    this.childNotes.set(child.notes || '');

    this.showChildModal.set(true);
  }

  openHistory(child: Child): void {
    this.selectedChildForHistory.set(child);
  }

  closeHistory(): void {
    this.selectedChildForHistory.set(null);
  }

  getChildSessions(childId: string) {
    const user = this.authService.currentUser();
    if (!user) return [];
    return this.dataService.getSessionsForChild(childId).filter(s => s.specialistId === user.id);
  }

  getChildBillableCount(childId: string): number {
    return this.getChildSessions(childId).filter(s => isBillableSessionStatus(s.status)).length;
  }

  getChildTotalEarnings(childId: string): number {
    return this.getChildSessions(childId).reduce(
      (sum, s) => sum + this.dataService.getSessionEffectivePrice(s),
      0
    );
  }

  getSessionBillablePrice(session: SessionRecord): number {
    return this.dataService.getSessionEffectivePrice(session);
  }

  formatDate(dateStr: string): string {
    return formatLocalizedDate(dateStr, this.lang.lang());
  }

  getSpecialistName(specId: string): string {
    const user = this.authService.currentUser();
    if (user && user.id === specId) {
      return user.name;
    }
    return this.dataService.getSpecialistById(specId)?.name || this.lang.t('common.notSpecified');
  }
}
