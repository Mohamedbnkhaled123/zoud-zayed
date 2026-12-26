import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService, ADMIN_USER } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Specialist } from '../../models';
import { formatLocalizedDate } from '../../utils/arabic-utils';

export type SpecialistStatusTab = 'all' | 'inactive' | 'active';

@Component({
  selector: 'app-admin-specialists',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-specialists.component.html',
  styleUrl: './admin-specialists.component.scss'
})
export class AdminSpecialistsComponent {
  readonly dataService = inject(DataService);
  readonly authService = inject(AuthService);
  readonly toast = inject(ToastService);
  readonly lang = inject(LanguageService);

  readonly adminName = ADMIN_USER.name;

  readonly statusTab = signal<SpecialistStatusTab>('all');
  readonly searchQuery = signal<string>('');

  readonly allSpecialists = computed(() => {
    // Sort pending/inactive first so Admin immediately spots new registrations
    return [...this.dataService.specialists()].sort((a, b) => {
      if (a.isActive !== b.isActive) {
        return a.isActive ? 1 : -1;
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  });

  readonly inactiveSpecialists = computed(() =>
    this.allSpecialists().filter(s => !s.isActive)
  );

  readonly activeSpecialists = computed(() =>
    this.allSpecialists().filter(s => s.isActive)
  );

  readonly filteredSpecialists = computed(() => {
    const tab = this.statusTab();
    const query = this.searchQuery().trim().toLowerCase();

    let list = this.allSpecialists();
    if (tab === 'inactive') {
      list = this.inactiveSpecialists();
    } else if (tab === 'active') {
      list = this.activeSpecialists();
    }

    if (query) {
      list = list.filter(
        s =>
          s.name.toLowerCase().includes(query) ||
          (s.email && s.email.toLowerCase().includes(query)) ||
          (s.specialty && s.specialty.toLowerCase().includes(query)) ||
          (s.phone && s.phone.includes(query))
      );
    }

    return list;
  });

  setStatusTab(tab: SpecialistStatusTab): void {
    this.statusTab.set(tab);
  }

  activateSpecialist(spec: Specialist): void {
    if (!this.authService.isAdmin()) {
      this.toast.showError(this.lang.t('toast.adminOnly'));
      return;
    }
    this.dataService.setSpecialistActive(spec.id, true);
  }

  deactivateSpecialist(spec: Specialist): void {
    if (!this.authService.isAdmin()) {
      this.toast.showError(this.lang.t('toast.adminOnly'));
      return;
    }
    if (confirm(this.lang.t('admin.confirmDeactivate', { name: spec.name }))) {
      this.dataService.setSpecialistActive(spec.id, false);
    }
  }

  deleteSpecialist(spec: Specialist): void {
    if (!this.authService.isAdmin()) {
      this.toast.showError(this.lang.t('toast.unauthorized'));
      return;
    }

    if (confirm(this.lang.t('admin.confirmDelete', { name: spec.name }))) {
      this.dataService.deleteSpecialist(spec.id);
    }
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    return formatLocalizedDate(dateStr, this.lang.lang());
  }
}
