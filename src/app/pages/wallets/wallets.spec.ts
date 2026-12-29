import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Wallets } from './wallets';

describe('Wallets', () => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [Wallets],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Wallets);
    fixture.detectChanges();
    http.expectOne('/api/wallets').flush([
      { id: 1, name: 'Карта', currency: 'RUB', balance: 4, archived: false },
      { id: 2, name: 'Копилка', currency: 'EUR', balance: 0, archived: false },
      { id: 3, name: 'Старый', currency: 'USD', balance: 3, archived: true },
    ]);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, http };
  }

  it('rejects whitespace and balances outside NUMERIC(19,2)', () => {
    const { page, http } = setup();
    for (const [name, balance] of [
      ['  ', '0'],
      ['X', '100000000000000000'],
      ['X', '1.345'],
      ['X', '1e2'],
    ]) {
      page.form.patchValue({ name, balance });
      page.add();
      expect(page.form.invalid).toBe(true);
    }
    http.verify();
  });

  it('sends an exact negative decimal and keeps the form until creation succeeds', () => {
    const { page, http, fixture } = setup();
    expect(fixture.nativeElement.querySelector('label[for=balance]').textContent).toBe('Баланс');
    page.form.setValue({ name: ' К ', balance: '-99999999999999999,99', currency: 'USD' });
    page.add();
    page.add();
    const req = http.expectOne({ method: 'POST', url: '/api/wallets' });
    expect(req.request.body).toContain('"balance":-99999999999999999.99');
    expect(JSON.parse(req.request.body).name).toBe('К');
    req.flush(
      { message: 'Wallet name already exists' },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(page.form.controls.balance.value).toBe('-99999999999999999,99');
    expect(page.save.error()).toContain('уже есть');
    page.add();
    http.expectOne('/api/wallets').flush('{}', { status: 201, statusText: 'Created' });
    http.expectOne('/api/wallets').flush('[]');
    expect(page.save.error()).toBeNull();
    expect(page.form.getRawValue()).toEqual({ name: '', balance: '0', currency: 'RUB' });
    http.verify();
  });

  it('requires zero only for archiving and prevents repeat toggles', () => {
    const { page, http } = setup();
    const [active, empty, old] = page.list.data()!;
    page.archive(active);
    http.expectNone('/api/wallets/1/archived');
    for (const wallet of [empty, old]) {
      page.archive(wallet);
      page.archive(wallet);
      http
        .expectOne({ method: 'PATCH', url: '/api/wallets/' + wallet.id + '/archived' })
        .flush('{}');
      http.expectOne('/api/wallets').flush('[]');
    }
    http.verify();
  });
});
