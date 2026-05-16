import { Injectable, computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthApi, LoginRequest, LoginResponse } from '../api/auth.api';

type AuthState = 'idle' | 'loading' | 'authenticated' | 'error';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly tokenStorageKey = 'home-budget.jwt';
  private readonly _token = signal<string | null>(this.readStoredToken());
  private readonly _state = signal<AuthState>(this._token() ? 'authenticated' : 'idle');
  private readonly _error = signal<string | null>(null);

  readonly token = computed(() => this._token());
  readonly state = computed(() => this._state());
  readonly error = computed(() => this._error());
  readonly isAuthenticated = computed(() => Boolean(this._token()));

  constructor(private readonly api: AuthApi) {}

  async login(request: LoginRequest): Promise<void> {
    this._state.set('loading');
    this._error.set(null);

    try {
      const response = await firstValueFrom(this.api.login(request));
      const token = this.extractToken(response);

      if (!token) {
        throw new Error('JWT не найден в ответе сервера');
      }

      this.saveToken(token);
      this._state.set('authenticated');
    } catch (e) {
      this.clearToken();
      this._state.set('error');
      this._error.set(this.getErrorMessage(e, 'Не удалось авторизоваться'));
    }
  }

  logout(): void {
    this.clearToken();
    this._state.set('idle');
    this._error.set(null);
  }

  private saveToken(token: string): void {
    this._token.set(token);
    localStorage.setItem(this.tokenStorageKey, token);
  }

  private clearToken(): void {
    this._token.set(null);
    localStorage.removeItem(this.tokenStorageKey);
  }

  private readStoredToken(): string | null {
    return localStorage.getItem(this.tokenStorageKey);
  }

  private extractToken(response: LoginResponse): string | null {
    const rawResponse = response.trim();

    if (!rawResponse) {
      return null;
    }

    try {
      const parsed = JSON.parse(rawResponse) as
        | string
        | { token?: string; jwt?: string; accessToken?: string };

      if (typeof parsed === 'string') {
        return parsed.trim() || null;
      }

      return parsed.token ?? parsed.jwt ?? parsed.accessToken ?? null;
    } catch {
      return rawResponse;
    }
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.message;
      if (typeof message === 'string' && message.trim()) {
        return message;
      }

      if (error.status === 401 || error.status === 403) {
        return 'Неверный логин или пароль';
      }
    }

    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }

    return fallback;
  }
}
