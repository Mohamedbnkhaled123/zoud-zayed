import { Component, inject, computed, signal, input, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { isBillableSessionStatus } from '../../models';
import { formatLocalizedCurrency } from '../../utils/arabic-utils';

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './finance.component.html',
  styleUrl: './finance.component.scss'
})
export class FinanceComponent {
  readonly dataService = inject(DataService);
  readonly authService = inject(AuthService);
  readonly toast = inject(ToastService);
  readonly lang = inject(LanguageService);

  /** Optional 'YYYY-MM' filter passed from Monthly Analytics Dashboard */
  readonly selectedMonthKey = input<string | null>(null);

  sessionPriceInput = signal<number | null>(
    this.dataService.settings().defaultSessionPrice > 0
      ? this.dataService.settings().defaultSessionPrice
      : null
  );

  readonly isEnabled = computed(() => this.dataService.settings().enablePriceCalculation);
  readonly sessionPrice = computed(() => this.dataService.settings().defaultSessionPrice);

  constructor() {
    effect(() => {
      const currentDefault = this.dataService.settings().defaultSessionPrice;
      const desired = currentDefault > 0 ? currentDefault : null;
      if (this.sessionPriceInput() !== desired) {
        this.sessionPriceInput.set(desired);
      }
    });
  }

  toggleCalculation(): void {
    const nextState = !this.isEnabled();
    this.dataService.setPriceCalculationEnabled(nextState);
  }

  onPriceChange(val: number | string | null): void {
    const parsed = val === '' || val === null || val === undefined ? null : Number(val);
    this.sessionPriceInput.set(parsed);
    if (parsed !== null && !isNaN(parsed) && parsed >= 0) {
      this.dataService.setDefaultSessionPrice(parsed);
    } else if (parsed === null) {
      this.dataService.setDefaultSessionPrice(0);
    }
  }

  updateSessionPrice(): void {
    const raw = this.sessionPriceInput();
    const price = raw === null || raw === undefined ? 0 : Number(raw);
    if (isNaN(price) || price < 0) {
      this.toast.showError(this.lang.t('toast.invalidPrice'));
      return;
    }
    this.dataService.setDefaultSessionPrice(price);
    if (price > 0) {
      this.toast.showSuccess(
        this.lang.t('toast.priceSaved', { price: formatLocalizedCurrency(price, this.lang.lang()) })
      );
    } else {
      this.toast.showInfo(this.lang.t('toast.priceCountOnly'));
    }
  }

  private readonly scopedBillableSessions = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    const monthPrefix = this.selectedMonthKey();
    return this.dataService
      .sessions()
      .filter(
        s =>
          s.specialistId === user.id &&
          isBillableSessionStatus(s.status) &&
          (!monthPrefix || s.date.startsWith(monthPrefix))
      );
  });

  readonly totalBillableCount = computed(() => this.scopedBillableSessions().length);

  readonly totalEarnings = computed(() =>
    this.scopedBillableSessions().reduce(
      (sum, s) => sum + this.dataService.getSessionEffectivePrice(s),
      0
    )
  );

  readonly formattedTotalEarnings = computed(() =>
    formatLocalizedCurrency(this.totalEarnings(), this.lang.lang())
  );

  formatAmount(amount: number): string {
    return formatLocalizedCurrency(amount, this.lang.lang());
  }
}
