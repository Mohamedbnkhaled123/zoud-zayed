import { Component, inject, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FinanceComponent } from '../finance/finance.component';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { LanguageService } from '../../services/language.service';
import {
  formatLocalizedDate,
  formatLocalizedCurrency,
  formatSessionTiming,
  getMonthNames,
  translateWeekDay
} from '../../utils/arabic-utils';
import { SessionRecord, isBillableSessionStatus } from '../../models';

export interface MonthlyChildAnalyticsItem {
  childId: string;
  name: string;
  age: number;
  diagnosis: string;
  guardianName: string;
  guardianPhone: string;
  scheduleDays: string[];
  defaultStartTime?: string;
  defaultEndTime?: string;
  sessionDurationMinutes?: number;
  notes?: string;
  isExtraCoverChild: boolean;
  isRegularChild: boolean;
  totalSessionsCount: number;
  billableCount: number;
  attendedCount: number;
  noShowCount: number;
  cancelledCount: number;
  coverCount: number;
  hasCover: boolean;
  coveredSpecialistNames: string[];
  monthlyCost: number;
  attendedSessions: SessionRecord[];
  noShowSessions: SessionRecord[];
  cancelledSessions: SessionRecord[];
  allSessions: SessionRecord[];
}

export interface MonthlySpecialistAnalyticsItem {
  id: string;
  name: string;
  specialty: string;
  childrenCount: number;
  billableSessionsCount: number;
  totalEarnings: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, FinanceComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent {
  readonly dataService = inject(DataService);
  readonly authService = inject(AuthService);
  readonly lang = inject(LanguageService);

  private readonly now = new Date();
  readonly selectedMonth = signal<number>(this.now.getMonth()); // 0..11
  readonly selectedYear = signal<number>(this.now.getFullYear());

  // Optional on-demand panels (only Billing Settings and Specialists Analysis)
  showFinanceAccounts = signal<boolean>(false);
  showSpecialistsAnalysis = signal<boolean>(false);

  // Selected child ID for Monthly Child Details Modal
  selectedChildIdForDetail = signal<string | null>(null);

  readonly monthOptions = computed(() =>
    getMonthNames(this.lang.lang()).map((label, index) => ({ index, label }))
  );

  readonly yearOptions = computed(() => {
    const curYear = this.now.getFullYear();
    const years = new Set<number>([curYear - 1, curYear, curYear + 1, this.selectedYear()]);
    for (const s of this.dataService.sessions()) {
      const y = Number(s.date.slice(0, 4));
      if (!isNaN(y) && y > 2000) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  });

  readonly selectedMonthKey = computed(() => {
    const m = String(this.selectedMonth() + 1).padStart(2, '0');
    return `${this.selectedYear()}-${m}`;
  });

  readonly selectedMonthLabel = computed(() => {
    const names = getMonthNames(this.lang.lang());
    return names[this.selectedMonth()] || '';
  });

  readonly isCurrentMonthSelected = computed(
    () => this.selectedMonth() === this.now.getMonth() && this.selectedYear() === this.now.getFullYear()
  );

  prevMonth(): void {
    if (this.selectedMonth() === 0) {
      this.selectedMonth.set(11);
      this.selectedYear.update(y => y - 1);
    } else {
      this.selectedMonth.update(m => m - 1);
    }
  }

  nextMonth(): void {
    if (this.selectedMonth() === 11) {
      this.selectedMonth.set(0);
      this.selectedYear.update(y => y + 1);
    } else {
      this.selectedMonth.update(m => m + 1);
    }
  }

  goToCurrentMonth(): void {
    this.selectedMonth.set(this.now.getMonth());
    this.selectedYear.set(this.now.getFullYear());
  }

  onMonthSelect(monthIndex: number | string): void {
    this.selectedMonth.set(Number(monthIndex));
  }

  onYearSelect(year: number | string): void {
    this.selectedYear.set(Number(year));
  }

  toggleFinanceAccounts(): void {
    this.showFinanceAccounts.update(v => !v);
  }

  toggleSpecialistsAnalysis(): void {
    this.showSpecialistsAnalysis.update(v => !v);
  }

  // Strictly scoped to logged-in user
  readonly myChildren = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    return this.dataService.children().filter(c => c.specialistId === user.id);
  });

  // Only sessions belonging to logged-in user in the selected month (YYYY-MM)
  readonly myMonthlySessions = computed<SessionRecord[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    const monthPrefix = this.selectedMonthKey();
    return this.dataService
      .sessions()
      .filter(s => s.specialistId === user.id && s.date.startsWith(monthPrefix));
  });

  // Settings
  readonly isPriceCalculationEnabled = computed(() => this.dataService.settings().enablePriceCalculation);
  readonly sessionPrice = computed(() => this.dataService.settings().defaultSessionPrice);

  // Monthly KPIs (No Today's Sessions!)
  readonly monthlyAttendedCount = computed(() =>
    this.myMonthlySessions().filter(s => s.status === 'attended').length
  );

  readonly monthlyNoShowCount = computed(() =>
    this.myMonthlySessions().filter(s => s.status === 'absent').length
  );

  readonly monthlyCancelledCount = computed(() =>
    this.myMonthlySessions().filter(s => s.status === 'cancelled').length
  );

  readonly monthlyBillableCount = computed(() =>
    this.myMonthlySessions().filter(s => isBillableSessionStatus(s.status)).length
  );

  readonly monthlyAttendanceRate = computed(() => {
    const total = this.monthlyAttendedCount() + this.monthlyNoShowCount();
    if (total === 0) return 0;
    return Math.round((this.monthlyAttendedCount() / total) * 100);
  });

  readonly monthlyCalculatedEarnings = computed(() => {
    return this.myMonthlySessions().reduce(
      (sum, s) => sum + this.dataService.getSessionEffectivePrice(s),
      0
    );
  });

  readonly formattedMonthlyEarnings = computed(() =>
    formatLocalizedCurrency(this.monthlyCalculatedEarnings(), this.lang.lang())
  );

  // Monthly Children Analytics Table (Permanent children + Cover children worked in selected month)
  readonly monthlyChildrenAnalytics = computed<MonthlyChildAnalyticsItem[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];

    const permanentChildren = this.myChildren();
    const sessions = this.myMonthlySessions();

    const sessionsByChild = new Map<string, SessionRecord[]>();
    for (const s of sessions) {
      const list = sessionsByChild.get(s.childId) || [];
      list.push(s);
      sessionsByChild.set(s.childId, list);
    }

    const handledChildIds = new Set<string>();
    const result: MonthlyChildAnalyticsItem[] = [];

    const buildItem = (
      childId: string,
      profile: {
        name: string;
        age: number;
        diagnosis: string;
        guardianName: string;
        guardianPhone: string;
        scheduleDays?: string[];
        defaultStartTime?: string;
        defaultEndTime?: string;
        sessionDurationMinutes?: number;
        notes?: string;
      },
      isRegularChild: boolean,
      isExtraCoverChild: boolean
    ): MonthlyChildAnalyticsItem => {
      const childSessions = [...(sessionsByChild.get(childId) || [])].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      const attendedSessions = childSessions.filter(s => s.status === 'attended');
      const noShowSessions = childSessions.filter(s => s.status === 'absent');
      const cancelledSessions = childSessions.filter(s => s.status === 'cancelled');
      const coverSessions = childSessions.filter(s => s.isCover);

      const colleagueNames = Array.from(
        new Set(
          coverSessions
            .map(s => s.coveredSpecialistName?.trim())
            .filter((n): n is string => !!n)
        )
      );

      const monthlyCost = childSessions.reduce(
        (sum, s) => sum + this.dataService.getSessionEffectivePrice(s),
        0
      );

      return {
        childId,
        name: profile.name,
        age: profile.age || 0,
        diagnosis: profile.diagnosis || '',
        guardianName: profile.guardianName || '',
        guardianPhone: profile.guardianPhone || '',
        scheduleDays: profile.scheduleDays || [],
        defaultStartTime: profile.defaultStartTime,
        defaultEndTime: profile.defaultEndTime,
        sessionDurationMinutes: profile.sessionDurationMinutes,
        notes: profile.notes,
        isExtraCoverChild,
        isRegularChild,
        totalSessionsCount: childSessions.length,
        billableCount: attendedSessions.length + noShowSessions.length,
        attendedCount: attendedSessions.length,
        noShowCount: noShowSessions.length,
        cancelledCount: cancelledSessions.length,
        coverCount: coverSessions.length,
        hasCover: coverSessions.length > 0,
        coveredSpecialistNames: colleagueNames,
        monthlyCost,
        attendedSessions,
        noShowSessions,
        cancelledSessions,
        allSessions: childSessions
      };
    };

    // 1. All permanent children assigned to this user
    for (const c of permanentChildren) {
      handledChildIds.add(c.id);
      result.push(buildItem(c.id, c, true, false));
    }

    // 2. Any Cover children (colleague's existing child OR extra cover-only child) worked this month
    for (const [childId, childSessions] of sessionsByChild.entries()) {
      if (handledChildIds.has(childId)) continue;
      handledChildIds.add(childId);

      const existingChild = this.dataService.getChildById(childId);
      const sampleCoverData = childSessions.find(s => s.coverChildData)?.coverChildData;

      if (existingChild) {
        result.push(buildItem(childId, existingChild, false, false));
      } else if (sampleCoverData) {
        result.push(buildItem(childId, sampleCoverData, false, true));
      } else {
        result.push(
          buildItem(
            childId,
            {
              name: this.lang.t('common.unknownChild'),
              age: 0,
              diagnosis: '',
              guardianName: '',
              guardianPhone: ''
            },
            false,
            true
          )
        );
      }
    }

    return result.sort((a, b) => {
      if (b.billableCount !== a.billableCount) return b.billableCount - a.billableCount;
      return b.totalSessionsCount - a.totalSessionsCount;
    });
  });

  readonly monthlyCoverChildrenCount = computed(() =>
    this.monthlyChildrenAnalytics().filter(c => !c.isRegularChild).length
  );

  // Live reactive detail item for the modal
  readonly selectedChildDetail = computed<MonthlyChildAnalyticsItem | null>(() => {
    const id = this.selectedChildIdForDetail();
    if (!id) return null;
    return this.monthlyChildrenAnalytics().find(c => c.childId === id) || null;
  });

  openChildDetail(item: MonthlyChildAnalyticsItem): void {
    this.selectedChildIdForDetail.set(item.childId);
  }

  closeChildDetail(): void {
    this.selectedChildIdForDetail.set(null);
  }

  // Monthly Specialists Analytics (Optional on-demand; respects privacy!)
  readonly monthlySpecialistsAnalytics = computed<MonthlySpecialistAnalyticsItem[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];

    const monthPrefix = this.selectedMonthKey();

    if (user.role === 'specialist') {
      return [{
        id: user.id,
        name: user.name,
        specialty: user.specialty || '',
        childrenCount: this.monthlyChildrenAnalytics().length,
        billableSessionsCount: this.monthlyBillableCount(),
        totalEarnings: this.monthlyCalculatedEarnings()
      }];
    }

    // Admin view: aggregated monthly counts without exposing private child details
    const specialists = this.dataService.specialists();
    const children = this.dataService.children();
    const monthSessions = this.dataService
      .sessions()
      .filter(s => s.date.startsWith(monthPrefix) && isBillableSessionStatus(s.status));

    return specialists
      .map(s => {
        const specChildren = children.filter(c => c.specialistId === s.id);
        const specSessions = monthSessions.filter(sess => sess.specialistId === s.id);
        const earnings = specSessions.reduce(
          (sum, sess) => sum + this.dataService.getSessionEffectivePrice(sess),
          0
        );
        return {
          id: s.id,
          name: s.name,
          specialty: s.specialty,
          childrenCount: specChildren.length,
          billableSessionsCount: specSessions.length,
          totalEarnings: earnings
        };
      })
      .sort((a, b) => b.billableSessionsCount - a.billableSessionsCount);
  });

  // Formatting helpers
  formatDate(dateStr: string): string {
    return formatLocalizedDate(dateStr, this.lang.lang());
  }

  formatCurrencyAmount(amount: number): string {
    return formatLocalizedCurrency(amount, this.lang.lang());
  }

  formatTiming(start?: string | null, end?: string | null, dur?: number | null): string {
    return formatSessionTiming(start, end, dur, this.lang.lang());
  }

  translateDay(day: string): string {
    return translateWeekDay(day, this.lang.lang());
  }
}
