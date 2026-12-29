import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Login } from './login';

describe('Login', () => {
  function setup(returnUrl = '/') {
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ returnUrl }) } },
        },
      ],
    });
    const component = TestBed.createComponent(Login).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    return { component, http, navigate };
  }

  it('rejects blank credentials and passwords longer than 72 UTF-8 bytes', async () => {
    const { component, http } = setup();
    for (const password of [' ', 'Ы'.repeat(37)]) {
      component.form.setValue({ username: 'user', password });
      await component.submit();
      expect(component.form.invalid).toBe(true);
    }
    http.verify();
  });

  it('trims usernames only, locks repeat submissions and reports invalid credentials', async () => {
    const { component, http, navigate } = setup();
    component.form.setValue({ username: ' user ', password: ' pass ' });
    const result = component.submit();
    await component.submit();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ username: 'user', password: ' pass ' });
    req.flush(
      { message: 'Invalid username or password' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await result;
    expect(component.auth.error()).toContain('Неверный');
    expect(navigate).not.toHaveBeenCalled();
    http.verify();
  });

  it.each([
    ['/wallets', '/wallets'],
    ['https://example.invalid', '/'],
    ['/login', '/'],
  ])('allows only application destinations after login from %s', async (url, destination) => {
    const { component, navigate } = setup(url);
    vi.spyOn(component.auth, 'login').mockResolvedValue(true);
    component.form.setValue({ username: 'user', password: 'pass' });
    await component.submit();
    expect(navigate).toHaveBeenCalledWith(destination, { replaceUrl: true });
  });
});
