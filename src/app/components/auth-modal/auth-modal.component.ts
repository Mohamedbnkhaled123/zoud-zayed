import { Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';

export type AuthModalMode = 'login' | 'register';

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './auth-modal.component.html',
  styleUrl: './auth-modal.component.scss'
})
export class AuthModalComponent {
  readonly authService = inject(AuthService);
  readonly toast = inject(ToastService);
  readonly lang = inject(LanguageService);

  @Output() closeModal = new EventEmitter<void>();

  mode = signal<AuthModalMode>('login');

  // Shared fields
  emailInput = signal<string>('');
  passwordInput = signal<string>('');

  // Registration-only fields
  nameInput = signal<string>('');
  specialtyInput = signal<string>('');
  phoneInput = signal<string>('');
  confirmPasswordInput = signal<string>('');

  errorMessage = signal<string>('');
  infoMessage = signal<string>('');

  setMode(nextMode: AuthModalMode): void {
    this.mode.set(nextMode);
    this.errorMessage.set('');
    this.infoMessage.set('');
  }

  clearMessages(): void {
    this.errorMessage.set('');
    this.infoMessage.set('');
  }

  async handleLogin(): Promise<void> {
    this.clearMessages();
    const email = this.emailInput().trim();
    const password = this.passwordInput();

    if (!email) {
      this.errorMessage.set(this.lang.t('auth.errInvalidEmail'));
      return;
    }
    if (!password) {
      this.errorMessage.set(this.lang.t('auth.errPassword'));
      return;
    }

    const res = await this.authService.loginWithEmail(email, password);
    if (res.success) {
      this.closeModal.emit();
    } else {
      this.errorMessage.set(res.message);
    }
  }

  async handleRegister(): Promise<void> {
    this.clearMessages();
    const name = this.nameInput().trim();
    const email = this.emailInput().trim();
    const password = this.passwordInput();
    const confirmPass = this.confirmPasswordInput();

    if (!name) {
      this.errorMessage.set(this.lang.t('auth.errName'));
      return;
    }
    if (!email) {
      this.errorMessage.set(this.lang.t('auth.errInvalidEmail'));
      return;
    }
    if (!password || password.length < 6) {
      this.errorMessage.set(this.lang.t('auth.errWeakPassword'));
      return;
    }
    if (password !== confirmPass) {
      this.errorMessage.set(this.lang.t('auth.errPasswordMismatch'));
      return;
    }

    const res = await this.authService.registerSpecialist({
      name,
      email,
      password,
      specialty: this.specialtyInput().trim(),
      phone: this.phoneInput().trim()
    });

    if (res.success) {
      this.closeModal.emit();
    } else {
      this.errorMessage.set(res.message);
    }
  }

  async handleForgotPassword(): Promise<void> {
    this.clearMessages();
    const email = this.emailInput().trim();
    const res = await this.authService.sendPasswordReset(email);
    if (res.success) {
      this.infoMessage.set(res.message);
    } else {
      this.errorMessage.set(res.message);
    }
  }

  async handleLogout(): Promise<void> {
    await this.authService.logout();
    this.emailInput.set('');
    this.passwordInput.set('');
    this.confirmPasswordInput.set('');
    this.clearMessages();
  }

  onDismiss(): void {
    this.closeModal.emit();
  }
}
