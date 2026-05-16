import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface LoginRequest {
  username: string;
  password: string;
}

export type LoginResponse = string;

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly loginUrl = '/auth/login';

  constructor(private readonly http: HttpClient) {}

  login(request: LoginRequest): Observable<LoginResponse> {
    return this.http.post(this.loginUrl, request, { responseType: 'text' });
  }
}
