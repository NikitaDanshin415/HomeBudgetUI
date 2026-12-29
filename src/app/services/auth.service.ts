import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi, LoginRequest, LoginResponse } from '../api/auth.api';

const sessionKey = 'home-wallet.jwt';

interface Session {
  token: string;
  username: string;
  admin: boolean;
  expiresAt: number;
}

// Claims are only UI hints. HomeWallet verifies signatures and authorizes every request.
function readSession(response: LoginResponse): Session {
  const token = response?.token;
  if (
    response?.tokenType !== 'Bearer' ||
    typeof token !== 'string' ||
    !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)
  ) {
    throw new Error('Invalid login response');
  }
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
  const { sub, exp, roles } = JSON.parse(new TextDecoder().decode(bytes));
  if (
    typeof sub !== 'string' ||
    !sub.trim() ||
    !Number.isSafeInteger(exp) ||
    exp * 1000 <= Date.now() ||
    !Array.isArray(roles)
  ) {
    throw new Error('Invalid login claims');
  }
  return { token, username: sub, admin: roles.includes('ROLE_ADMIN'), expiresAt: exp * 1000 };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(null);
  private timer?: ReturnType<typeof setTimeout>;
  private attempt = 0;

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly isAdmin = computed(() => this.session()?.admin ?? false);
  readonly username = computed(() => this.session()?.username);

  constructor() {
    // Drop credentials left by the former persistent login. Never restore them.
    try {
      localStorage.removeItem('home-budget.jwt');
    } catch {
      // Local storage may be disabled independently of session storage.
    }
    // Restore before the router evaluates the first protected route.
    try {
      const token = sessionStorage.getItem(sessionKey);
      if (token !== null) {
        this.session.set(readSession({ token, tokenType: 'Bearer' }));
        this.scheduleExpiry();
      }
    } catch {
      this.clearSession();
    }
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  async login(request: LoginRequest): Promise<boolean> {
    if (this.loading() || this.currentSession()) return false;
    this.clearSession();
    const attempt = ++this.attempt;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await firstValueFrom(this.api.login(request));
      if (attempt !== this.attempt) return false;
      const session = readSession(result);
      this.session.set(session);
      try {
        sessionStorage.setItem(sessionKey, session.token);
      } catch {
        // A blocked or full storage should not prevent an in-memory login.
      }
      this.scheduleExpiry();
      return true;
    } catch (e) {
      if (attempt === this.attempt) {
        this.error.set(
          e instanceof HttpErrorResponse && [400, 401, 403].includes(e.status)
            ? 'Неверный логин или пароль'
            : 'Не удалось войти. Проверьте подключение к HomeWallet.',
        );
      }
      return false;
    } finally {
      if (attempt === this.attempt) this.loading.set(false);
    }
  }

  currentSession(): Session | null {
    const session = this.session();
    return session && session.expiresAt > Date.now() ? session : null;
  }

  expire(session: Session): void {
    if (session !== this.session()) return;
    this.logout(true);
  }

  logout(expired = false): void {
    ++this.attempt;
    this.clearSession();
    this.loading.set(false);
    this.error.set(expired ? 'Сессия истекла. Войдите снова.' : null);
    void this.router.navigate(['/login'], {
      replaceUrl: true,
      queryParams: expired ? { returnUrl: this.router.url } : {},
    });
  }

  private clearSession(): void {
    clearTimeout(this.timer);
    this.session.set(null);
    try {
      sessionStorage.removeItem(sessionKey);
    } catch {
      // The in-memory session has already been cleared.
    }
  }

  private scheduleExpiry(): void {
    const session = this.session();
    if (!session) return;
    const delay = session.expiresAt - Date.now();
    if (delay <= 0) this.expire(session);
    else this.timer = setTimeout(() => this.scheduleExpiry(), Math.min(delay, 2_147_483_647));
  }
}
