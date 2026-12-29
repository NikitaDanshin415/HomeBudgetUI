import { Injectable, inject } from '@angular/core';
import { Wallet } from '../models/wallet.model';
import { Balance } from '../models/balance.model';
import { BudgetHttp } from './budget-http';

@Injectable({ providedIn: 'root' })
export class WalletsApi {
  private readonly budget = inject(BudgetHttp);

  getAll() {
    return this.budget.get<Wallet[]>('wallets');
  }

  getBalance() {
    return this.budget.get<Balance>('balance');
  }

  create({ name, currency, balance }: Pick<Wallet, 'name' | 'currency' | 'balance'>) {
    return this.budget.post('wallets', { name, currency }, { balance });
  }

  archive(id: string) {
    return this.budget.toggleArchive('wallets', id);
  }
}
