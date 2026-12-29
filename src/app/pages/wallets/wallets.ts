import { Component, computed, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { WalletsApi } from '../../api/wallets.api';
import { Currency, Wallet } from '../../models/wallet.model';
import { Mutation, PageData } from '../../services/request-state';
import { decimal, formatMoney, minorUnits } from '../../shared/money';
import { balanceValidator, nameValidator } from '../../shared/validators';

@Component({
  selector: 'app-wallets',
  imports: [ReactiveFormsModule],
  templateUrl: './wallets.html',
})
export class Wallets implements OnInit {
  private readonly api = inject(WalletsApi);
  readonly list = new PageData<Wallet[]>();
  readonly save = new Mutation();
  readonly busy = computed(() => this.save.pending() || !this.list.data());
  readonly money = formatMoney;
  readonly groups = computed(() => {
    const wallets = this.list.data() ?? [];
    return [
      { title: 'Активные', wallets: wallets.filter((w) => !w.archived) },
      { title: 'Архив', wallets: wallets.filter((w) => w.archived) },
    ];
  });
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', nameValidator],
    balance: ['0', balanceValidator],
    currency: ['RUB' as Currency, Validators.required],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.save.error.set(null);
    this.list.load(this.api.getAll(), 'Не удалось загрузить кошельки.');
  }

  add(): void {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, balance, currency } = this.form.getRawValue();
    this.save.run(
      this.api.create({ name: name.trim(), balance: decimal(balance)!, currency }),
      'Не удалось создать кошелёк.',
      () => {
        this.form.reset();
        this.load();
      },
    );
  }

  canToggle(wallet: Wallet): boolean {
    return wallet.archived || minorUnits(wallet.balance) === 0n;
  }

  archive(wallet: Wallet): void {
    if (this.busy() || !this.canToggle(wallet)) return;
    this.save.run(this.api.archive(wallet.id), 'Не удалось изменить статус кошелька.', () =>
      this.load(),
    );
  }
}
