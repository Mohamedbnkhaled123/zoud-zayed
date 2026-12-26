import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HeaderComponent, ActiveTab } from './components/header/header.component';
import { FooterComponent } from './components/footer/footer.component';
import { ToastComponent } from './components/toast/toast.component';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { ChildrenComponent } from './components/children/children.component';
import { AttendanceComponent } from './components/attendance/attendance.component';
import { AdminSpecialistsComponent } from './components/admin-specialists/admin-specialists.component';
import { AuthModalComponent } from './components/auth-modal/auth-modal.component';
import { AuthService, ADMIN_WHATSAPP_NUMBER } from './services/auth.service';
import { LanguageService } from './services/language.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    HeaderComponent,
    FooterComponent,
    ToastComponent,
    DashboardComponent,
    ChildrenComponent,
    AttendanceComponent,
    AdminSpecialistsComponent,
    AuthModalComponent
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  readonly authService = inject(AuthService);
  readonly languageService = inject(LanguageService);

  // Days Log is the primary default home page
  readonly currentTab = signal<ActiveTab>('days');
  readonly isAuthModalOpen = signal<boolean>(false);
  readonly adminWhatsappNumber = ADMIN_WHATSAPP_NUMBER;

  constructor() {
    effect(() => {
      if (!this.authService.isAdmin() && this.currentTab() === 'admin-specialists') {
        this.currentTab.set('days');
      }
    });
  }

  setTab(tab: ActiveTab): void {
    if (tab === 'admin-specialists' && !this.authService.isAdmin()) {
      this.currentTab.set('days');
      return;
    }
    this.currentTab.set(tab);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Ignore in non-browser environments like jsdom
      }
    }
  }

  openAuthModal(): void {
    this.isAuthModalOpen.set(true);
  }

  closeAuthModal(): void {
    this.isAuthModalOpen.set(false);
  }
}
