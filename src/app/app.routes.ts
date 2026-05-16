import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { Wallets } from './pages/wallets/wallets';
import { Categories } from './pages/categories/categories';
import { Login } from './pages/login/login';
import { authGuard } from './services/auth.guard';

export const routes: Routes = [
  { path: 'login', component: Login },
  { path: '', component: Home, canActivate: [authGuard] },
  { path: 'wallets', component: Wallets, canActivate: [authGuard] },
  { path: 'categories', component: Categories, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
