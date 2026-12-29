import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap, throwError } from 'rxjs';
import { LOGIN_URL } from '../api/auth.api';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const url = new URL(request.url, document.baseURI);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) {
    return next(request);
  }
  const apiRequest = request.clone({ timeout: 30000, cache: 'no-store' });
  if (url.pathname === LOGIN_URL) return next(apiRequest);

  const auth = inject(AuthService);
  const session = auth.currentSession();
  if (!session) {
    if (auth.isAuthenticated()) auth.logout(true);
    return throwError(() => new HttpErrorResponse({ status: 401, url: request.url }));
  }
  return next(
    apiRequest.clone({
      setHeaders: { Authorization: 'Bearer ' + session.token },
    }),
  ).pipe(
    tap({
      error: (error) => {
        if (error instanceof HttpErrorResponse && error.status === 401) auth.expire(session);
      },
    }),
  );
};
