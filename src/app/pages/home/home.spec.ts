import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { EntryPanel } from './entry-panel';
import { Home } from './home';

const dollar = { id: 1, name: 'Cash', currency: 'USD', balance: 0, archived: false };
const ruble = { id: 2, name: 'Карта', currency: 'RUB', balance: 100, archived: false };
const archived = { id: 3, name: 'Старый', currency: 'EUR', balance: 0, archived: true };
const category = { id: 4, name: 'Категория', archived: false };
const oldCategory = { id: 5, name: 'Архив', archived: true };
const income = {
  id: 6,
  amount: 0.1,
  description: 'Бонус',
  walletId: 1,
  incomeCategoryId: 4,
  incomeDate: '2026-03-12',
};
const spend = {
  id: 7,
  amount: 1.04,
  description: null,
  walletId: 2,
  spendCategoryId: 4,
  date: '2026-03-12',
};

function setup() {
  TestBed.configureTestingModule({
    imports: [Home],
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(Home);
  const page = fixture.componentInstance;
  page.period.set(2026 * 12 + 2);
  fixture.detectChanges();

  function flushBalance() {
    http.expectOne('/api/balance').flush({ total: 1200.75, currency: 'RUB' });
  }
  function report(month: number, year = 2026) {
    const params = '?year=' + year + '&month=' + month;
    return {
      income: http.expectOne('/api/income' + params),
      spend: http.expectOne('/api/spend' + params),
    };
  }
  function flushReport() {
    const req = report(3);
    req.income.flush([
      income,
      { ...income, id: 8, amount: 0.2 },
      { ...income, id: 9, amount: 5, walletId: 2 },
    ]);
    req.spend.flush([spend, { ...spend, id: 10, spendCategoryId: 5, walletId: 3 }]);
    fixture.detectChanges();
  }

  http.expectOne('/api/wallets').flush([dollar, ruble, archived]);
  http.expectOne('/api/income-categories').flush([category, oldCategory]);
  http.expectOne('/api/spend-categories').flush([category, oldCategory]);
  flushBalance();
  flushReport();
  const [expenses, incomes] = fixture.debugElement
    .queryAll(By.directive(EntryPanel))
    .map((element) => element.componentInstance as EntryPanel);
  return { page, fixture, http, report, flushBalance, expenses, incomes };
}

describe('Monthly report', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(HttpTestingController).verify();
  });

  it('uses the server balance and groups totals by wallet currency including archived history', () => {
    const { page, fixture, expenses, incomes } = setup();
    expect(page.sums()).toEqual({ income: ['5,00 ₽', '0,30 $'], spend: ['1,04 ₽', '1,04 €'] });
    expect(page.balance.data()?.total).toBe('1200.75');
    expect(fixture.nativeElement.textContent).toContain('Бонус');
    expect(expenses.rows()[1]).toMatchObject({
      category: 'Архив',
      wallet: 'Старый',
      archived: true,
    });
    expect(incomes.activeCategories().length).toBe(1);
    expect(expenses.activeWallets().length).toBe(2);
    expenses.remove('10');
  });

  it('cancels obsolete requests and never combines results from different months', () => {
    const { page, report } = setup();
    page.changeMonth(1);
    expect(page.report.data()).toBeNull();
    const april = report(4);
    april.spend.flush([spend]);
    expect(page.sums()).toBeNull();
    page.changeMonth(1);
    expect(april.income.cancelled).toBe(true);
    const may = report(5);
    may.income.flush([]);
    may.spend.flush([]);
    expect(page.report.data()).toEqual({ income: [], spend: [] });
    expect(page.monthLabel()).toBe('Май 2026');
  });

  it('clears stale totals after a failed reload and handles a year boundary', () => {
    const { page, report } = setup();
    page.changeMonth(-3);
    const december = report(12, 2025);
    december.income.flush('', { status: 500, statusText: 'Error' });
    expect(december.spend.cancelled).toBe(true);
    expect(page.sums()).toBeNull();
    expect(page.loadError()).toBeTruthy();
    page.changeMonth(1);
    const january = report(1);
    january.income.flush([]);
    january.spend.flush([]);
    expect(page.loadError()).toBeNull();
  });

  it.each(['0', '-0.01', '0.001', '1e3', 'NaN', '999999999999999999', '   '])(
    'rejects invalid amount %s before sending a request',
    (amount) => {
      const { incomes } = setup();
      incomes.form.patchValue({ date: '2026-03-01', amount });
      incomes.add();
      expect(incomes.form.controls.amount.invalid).toBe(true);
    },
  );

  it('validates calendar dates, category membership and descriptions', () => {
    const { expenses } = setup();
    expenses.form.patchValue({ date: '2026-02-29', amount: '2' });
    expenses.add();
    expect(expenses.form.controls.date.invalid).toBe(true);
    expenses.form.patchValue({ date: '2026-02-28', categoryId: '5' });
    expenses.add();
    expenses.form.patchValue({ categoryId: '4', description: 'a'.repeat(501) });
    expenses.add();
    expect(expenses.form.controls.description.invalid).toBe(true);
  });

  it('posts the correct income fields once and retains the draft on error', () => {
    const { incomes, page, http, report, flushBalance } = setup();
    incomes.form.patchValue({ date: '2026-04-04', description: ' Тест ', amount: '1,25' });
    incomes.add();
    incomes.add();
    page.changeMonth(1);
    expect(page.month()).toBe(3);
    const req = http.expectOne({ method: 'POST', url: '/api/income' });
    expect(JSON.parse(req.request.body)).toEqual({
      incomeDate: '2026-04-04',
      description: 'Тест',
      amount: 1.25,
      walletId: 1,
      incomeCategoryId: 4,
    });
    req.flush({ message: 'Invalid' }, { status: 400, statusText: 'Bad Request' });
    expect(page.save.error()).toBeTruthy();
    expect(incomes.form.controls.amount.value).toBe('1,25');
    expect(incomes.form.controls.description.value).toBe(' Тест ');
    http.verify();
    incomes.add();
    http.expectOne('/api/income').flush('{}', { status: 201, statusText: 'Created' });
    expect(incomes.form.controls.amount.value).toBe('');
    expect(page.save.error()).toBeNull();
    const current = report(3);
    current.income.flush([]);
    current.spend.flush([]);
    flushBalance();
    expect(page.report.data()?.income).toEqual([]);
    expect(page.notice()).toContain('04.04.2026');
  });

  it('serializes the spend DTO using date, spendCategoryId and a nullable description', () => {
    const { expenses, http, report, flushBalance } = setup();
    expenses.form.patchValue({ date: '2026-03-11', amount: '0002,31', description: ' ' });
    expenses.add();
    const req = http.expectOne({ method: 'POST', url: '/api/spend' });
    expect(JSON.parse(req.request.body)).toEqual({
      date: '2026-03-11',
      walletId: 1,
      spendCategoryId: 4,
      description: null,
      amount: 2.31,
    });
    req.flush('{}');
    const current = report(3);
    current.income.flush([]);
    current.spend.flush([spend]);
    flushBalance();
  });

  it('requires confirmation, serializes deletes and reloads the report after 204', () => {
    const { expenses, http, report, flushBalance } = setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    expenses.remove('7');
    http.verify();
    expenses.remove('7');
    expenses.remove('7');
    expect(confirm).toHaveBeenCalledTimes(2);
    http
      .expectOne({ method: 'DELETE', url: '/api/spend/7' })
      .flush(null, { status: 204, statusText: 'No Content' });
    const current = report(3);
    current.income.flush([]);
    current.spend.flush([]);
    flushBalance();
  });

  it('handles the rendered form with default selects, decimal comma and a long wallet ID', async () => {
    const { fixture, page, http, report, flushBalance } = setup();
    page.reload();
    http
      .expectOne('/api/wallets')
      .flush('[{"id":9007199254740993,"name":"A","balance":0,"currency":"RUB","archived":false}]');
    http.expectOne('/api/income-categories').flush([category]);
    http.expectOne('/api/spend-categories').flush([category]);
    flushBalance();
    const current = report(3);
    current.income.flush([]);
    current.spend.flush([]);
    await fixture.whenStable();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('app-entry-panel form');
    const wallet = form.querySelector<HTMLSelectElement>('[formControlName=walletId]')!;
    wallet.value = '9007199254740993';
    wallet.dispatchEvent(new Event('change'));
    for (const [field, value] of [
      ['date', '2026-03-12'],
      ['amount', '1,50'],
    ]) {
      const input = form.querySelector<HTMLInputElement>('[formControlName=' + field + ']')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    form.querySelector('button')!.click();
    fixture.detectChanges();
    expect(form.querySelector('fieldset')!.disabled).toBe(true);
    const req = http.expectOne('/api/spend');
    expect(req.request.body).toContain('"walletId":9007199254740993');
    expect(req.request.body).toContain('"amount":1.50');
    req.flush('', { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(form.querySelector('fieldset')!.disabled).toBe(false);
    expect(form.querySelector<HTMLInputElement>('[formControlName=amount]')!.value).toBe('1,50');
  });
});
