import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { nameValidator, passwordValidator } from '../../shared/validators';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly form = inject(FormBuilder).nonNullable.group({
    username: ['', nameValidator],
    password: ['', passwordValidator],
  });

  async submit(): Promise<void> {
    if (this.form.invalid || this.auth.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    const { username, password } = this.form.getRawValue();
    if (await this.auth.login({ username: username.trim(), password })) {
      const target = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';
      const allowed = ['/', '/wallets', '/categories', '/users'];
      await this.router.navigateByUrl(allowed.includes(target) ? target : '/', {
        replaceUrl: true,
      });
    }
  }
}
