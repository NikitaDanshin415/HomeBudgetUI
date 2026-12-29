import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Categories } from './categories';

describe('Categories', () => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [Categories],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Categories);
    fixture.detectChanges();
    const flush = () => {
      http.expectOne({ method: 'GET', url: '/api/income-categories' }).flush('[]');
      http.expectOne({ method: 'GET', url: '/api/spend-categories' }).flush('[]');
    };
    flush();
    return { http, flush, page: fixture.componentInstance };
  }

  it.each(['income', 'spend'] as const)('creates and archives a %s category', (type) => {
    const { http, flush, page } = setup();
    page.form.setValue({ name: '  ', type });
    page.add();
    http.verify();
    page.form.controls.name.setValue(' Еда ');
    page.add();
    page.add();
    const url = '/api/' + type + '-categories';
    const req = http.expectOne({ method: 'POST', url });
    expect(JSON.parse(req.request.body)).toEqual({ name: 'Еда' });
    req.flush('', { status: 500, statusText: 'Error' });
    expect(page.form.controls.name.value).toBe(' Еда ');
    page.add();
    http.expectOne(url).flush('{}');
    flush();
    expect(page.form.getRawValue()).toEqual({ name: '', type });
    expect(page.save.error()).toBeNull();
    page.archive(type, '4');
    page.archive(type, '4');
    http.expectOne({ method: 'PATCH', url: url + '/4/archived' }).flush('{}');
    flush();
    http.verify();
  });
});
