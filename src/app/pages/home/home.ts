import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { CategoriesApi } from '../../api/categories.api';
import { EntriesApi } from '../../api/entries.api';
import { WalletsApi } from '../../api/wallets.api';
import { Balance } from '../../models/balance.model';
import { Category, CategoryType } from '../../models/category.model';
import { Entry } from '../../models/entry.model';
import { Wallet } from '../../models/wallet.model';
import { Mutation, PageData } from '../../services/request-state';
import { formatMoney, totals } from '../../shared/money';
import { EntryPanel } from './entry-panel';

interface Directory {
  categories: Record<CategoryType, Category[]>;
  wallets: Wallet[];
}

@Component({
  selector: 'app-home',
  imports: [EntryPanel],
  providers: [Mutation],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  private readonly categories = inject(CategoriesApi);
  private readonly wallets = inject(WalletsApi);
  private readonly entries = inject(EntriesApi);
  readonly save = inject(Mutation);
  readonly directory = new PageData<Directory>();
  readonly report = new PageData<Record<CategoryType, Entry[]>>();
  readonly balance = new PageData<Balance>();
  readonly money = formatMoney;
  readonly notice = signal('');
  readonly types = ['spend', 'income'] as const;

  private readonly today = new Date();
  readonly period = signal(this.today.getFullYear() * 12 + this.today.getMonth());
  readonly firstPeriod = 12; // January, year 1
  readonly lastPeriod = 9999 * 12 + 11;
  readonly year = computed(() => Math.floor(this.period() / 12));
  readonly month = computed(() => (this.period() % 12) + 1);
  readonly monthLabel = computed(() => {
    const month = new Date(2000, this.month() - 1, 1).toLocaleString('ru-RU', { month: 'long' });
    return month[0].toUpperCase() + month.slice(1) + ' ' + this.year();
  });
  readonly walletMap = computed(
    () => new Map(this.directory.data()?.wallets.map((wallet) => [wallet.id, wallet])),
  );
  readonly sums = computed(() => {
    const data = this.report.data();
    if (!data || !this.directory.data()) return null;
    return {
      income: totals(data.income, this.walletMap()),
      spend: totals(data.spend, this.walletMap()),
    };
  });

  readonly loadError = computed(
    () => this.directory.error() || this.report.error() || this.balance.error(),
  );
  readonly loading = computed(
    () => this.directory.loading() || this.report.loading() || this.balance.loading(),
  );

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    if (this.save.pending()) return;
    this.notice.set('');
    this.save.error.set(null);
    this.directory.load(
      forkJoin({
        categories: this.categories.getAll(),
        wallets: this.wallets.getAll(),
      }),
      'Не удалось загрузить кошельки и категории.',
    );
    this.loadReport();
    this.loadBalance();
  }

  changeMonth(delta: number): void {
    const next = this.period() + delta;
    if (this.save.pending() || next < this.firstPeriod || next > this.lastPeriod) return;
    this.period.set(next);
    this.notice.set('');
    this.loadReport();
  }

  refreshAfterChange(date: string | null): void {
    // Keep the selected period. A backdated entry belongs to its own monthly report.
    const period =
      this.year().toString().padStart(4, '0') + '-' + String(this.month()).padStart(2, '0');
    this.notice.set(
      !date
        ? 'Операция удалена.'
        : date.startsWith(period + '-')
          ? 'Операция добавлена.'
          : 'Операция добавлена за ' + date.split('-').reverse().join('.') + '.',
    );
    this.loadReport();
    this.loadBalance();
  }

  private loadReport(): void {
    this.report.load(
      forkJoin({
        income: this.entries.incomes(this.year(), this.month()),
        spend: this.entries.expenses(this.year(), this.month()),
      }),
      'Не удалось загрузить операции за месяц.',
    );
  }

  private loadBalance(): void {
    this.balance.load(this.wallets.getBalance(), 'Не удалось загрузить общий баланс.');
  }
}
