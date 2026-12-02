import { Injectable, inject, signal } from '@angular/core';
import { LanguageService } from './language.service';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title?: string;
  message: string;
  dateStr?: string;
  isExiting?: boolean;
  undoLabel?: string;
  undoAction?: () => void;
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  private readonly langService = inject(LanguageService);
  private readonly _toasts = signal<ToastMessage[]>([]);
  public readonly toasts = this._toasts.asReadonly();

  showSuccess(
    message: string,
    title?: string,
    dateStr?: string,
    undoAction?: () => void,
    undoLabel?: string
  ): void {
    this.addToast(
      'success',
      message,
      title ?? this.langService.t('toast.successTitle'),
      dateStr,
      undoAction,
      undoLabel
    );
  }

  showError(message: string, title?: string): void {
    this.addToast('error', message, title ?? this.langService.t('toast.errorTitle'));
  }

  showInfo(
    message: string,
    title?: string,
    dateStr?: string,
    undoAction?: () => void,
    undoLabel?: string
  ): void {
    this.addToast(
      'info',
      message,
      title ?? this.langService.t('toast.infoTitle'),
      dateStr,
      undoAction,
      undoLabel
    );
  }

  triggerUndo(id: string): void {
    const target = this._toasts().find(t => t.id === id);
    if (!target || !target.undoAction) return;
    const action = target.undoAction;
    this.remove(id);
    action();
  }

  private addToast(
    type: 'success' | 'error' | 'info',
    message: string,
    title?: string,
    dateStr?: string,
    undoAction?: () => void,
    undoLabel?: string
  ): void {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast: ToastMessage = {
      id,
      type,
      title,
      message,
      dateStr,
      isExiting: false,
      undoAction,
      undoLabel: undoAction ? (undoLabel ?? this.langService.t('common.undo')) : undefined
    };

    this._toasts.update(current => [...current, newToast]);

    const visibleMs = undoAction ? 5200 : 2200;

    setTimeout(() => {
      this.markExiting(id);
    }, visibleMs);

    setTimeout(() => {
      this.remove(id);
    }, visibleMs + 350);
  }

  markExiting(id: string): void {
    this._toasts.update(current =>
      current.map(t => (t.id === id ? { ...t, isExiting: true } : t))
    );
  }

  dismiss(id: string): void {
    this.markExiting(id);
    setTimeout(() => {
      this.remove(id);
    }, 300);
  }

  remove(id: string): void {
    this._toasts.update(current => current.filter(t => t.id !== id));
  }
}
