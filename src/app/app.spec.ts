import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService } from './services/auth.service';
import { authInterceptor } from './services/auth.interceptor';

function token(role = 'USER', seconds = 3600) {
  const claims = {
    sub: 'Никита',
    roles: ['ROLE_' + role],
    exp: Math.floor(Date.now() / 1000) + seconds,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const body = btoa(String.fromCharCode(...bytes))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return 'e30.' + body + '.signature';
}

describe('HomeWallet session', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let client: HttpClient;
  let router: Router;

  function bootstrap() {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    client = TestBed.inject(HttpClient);
    router = TestBed.inject(Router);
  }

  function reload() {
    http.verify();
    TestBed.resetTestingModule();
    bootstrap();
  }

  beforeEach(() => {
    sessionStorage.removeItem('home-wallet.jwt');
    localStorage.setItem('home-budget.jwt', 'old-token');
    bootstrap();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.removeItem('home-wallet.jwt');
    http.verify();
  });

  async function login(jwt = token()) {
    const result = auth.login({ username: 'Никита', password: 'pass' });
    const request = http.expectOne({ method: 'POST', url: '/api/auth/login' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ token: jwt, tokenType: 'Bearer' });
    expect(await result).toBe(true);
    return jwt;
  }

  it('restores the same tab before routing and sends the original JWT after reload', async () => {
    const jwt = await login(token('ADMIN'));
    expect(sessionStorage.getItem('home-wallet.jwt')).toBe(jwt);
    reload();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await router.navigateByUrl('/wallets');
    fixture.detectChanges();
    expect(router.url).toBe('/wallets');
    expect(auth.username()).toBe('Никита');
    expect(auth.isAdmin()).toBe(true);
    const request = http.expectOne('/api/wallets');
    expect(request.request.headers.get('Authorization')).toBe('Bearer ' + jwt);
    request.flush('[]');
    await fixture.whenStable();
  });

  it.each(['broken', '', token('USER', -10)])('drops invalid stored JWT %#', (stored) => {
    sessionStorage.setItem('home-wallet.jwt', stored);
    reload();
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('home-wallet.jwt')).toBeNull();
  });

  it('keeps the original expiration across reloads', async () => {
    vi.useFakeTimers();
    await login(token('USER', 10));
    vi.advanceTimersByTime(6000);
    reload();
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    expect(auth.isAuthenticated()).toBe(true);
    vi.advanceTimersByTime(4001);
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('home-wallet.jwt')).toBeNull();
  });

  it('supports in-memory login when the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('Storage blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    reload();
    await login();
    expect(auth.isAuthenticated()).toBe(true);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    auth.logout();
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('discards the legacy token and redirects a protected route to login', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await router.navigateByUrl('/wallets');
    fixture.detectChanges();
    expect(router.url).toBe('/login?returnUrl=%2Fwallets');
    expect(localStorage.getItem('home-budget.jwt')).toBeNull();
    expect(fixture.nativeElement.querySelector('.logo').textContent).toBe('HomeWallet');
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
  });

  it.each(['ADMIN', 'USER'])('renders navigation for %s and clears it on logout', async (role) => {
    const fixture = TestBed.createComponent(App);
    await login(token(role));
    fixture.detectChanges();
    const header = fixture.nativeElement.querySelector('header');
    expect(header.textContent).toContain('Никита');
    expect(header.textContent).toContain('Кошельки');
    expect(header.textContent.includes('Пользователи')).toBe(role === 'ADMIN');
    expect(localStorage.getItem('home-budget.jwt')).toBeNull();
    header.querySelector('button').click();
    await fixture.whenStable();
    expect(router.url).toBe('/login');
    expect(auth.currentSession()).toBeNull();
    expect(sessionStorage.getItem('home-wallet.jwt')).toBeNull();
    expect(header.textContent).not.toContain('Никита');
  });

  it.each([
    null,
    'html',
    { token: 'bad', tokenType: 'Bearer' },
    { token: token(), tokenType: 'Other' },
    { token: token('USER', -10), tokenType: 'Bearer' },
  ])('rejects a malformed or expired login response %#', async (body) => {
    const result = auth.login({ username: 'test', password: 'pass' });
    http.expectOne('/api/auth/login').flush(body);
    expect(await result).toBe(false);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.loading()).toBe(false);
    expect(auth.error()).toBeTruthy();
  });

  it('only adds Bearer to the same-origin API and leaves the session on 403', async () => {
    const jwt = await login();
    for (const url of [
      '/assets/example',
      'https://other.invalid/api/wallets',
      '//example.invalid/api/balance',
      '/api/../outside',
    ]) {
      const result = firstValueFrom(client.get(url));
      const req = http.expectOne(url);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
      await result;
    }
    const result = firstValueFrom(client.get('/api/users'));
    const req = http.expectOne('/api/users');
    expect(req.request.headers.get('Authorization')).toBe('Bearer ' + jwt);
    req.flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('expires only the session that sent the failed request', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await login();
    const late = firstValueFrom(client.get('/api/balance'));
    const stale = http.expectOne('/api/balance');
    auth.logout();
    await login();
    stale.flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(late).rejects.toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(true);
    expect(sessionStorage.getItem('home-wallet.jwt')).toBe(auth.currentSession()?.token);
    const current = firstValueFrom(client.get('/api/balance'));
    http.expectOne('/api/balance').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(current).rejects.toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('home-wallet.jwt')).toBeNull();
    expect(navigate).toHaveBeenLastCalledWith(
      ['/login'],
      expect.objectContaining({ replaceUrl: true }),
    );
  });

  it('signs out at expiration without waiting for a request', async () => {
    vi.useFakeTimers();
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await login(token('USER', 2));
    vi.advanceTimersByTime(2001);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.error()).toContain('истекла');
  });

  it.each(['USER', 'ADMIN'])('checks the %s role on direct navigation to /users', async (role) => {
    await login(token(role));
    await router.navigateByUrl('/users');
    expect(router.url).toBe(role === 'ADMIN' ? '/users' : '/');
  });

  it('cancels the budget page requests on logout and fetches fresh data on the next login', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await login();
    await router.navigateByUrl('/wallets');
    fixture.detectChanges();
    const pending = http.expectOne('/api/wallets');
    auth.logout();
    await fixture.whenStable();
    expect(pending.cancelled).toBe(true);
    await login();
    await router.navigateByUrl('/wallets');
    fixture.detectChanges();
    http.expectOne('/api/wallets').flush('[]');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Загрузка кошельков');
  });
});
