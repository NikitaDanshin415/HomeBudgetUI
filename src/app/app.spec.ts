import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {provideRouter} from '@angular/router';
import {App} from './app';

const authStorageKey = 'home-budget.jwt';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient()],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render login link for anonymous users', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.logo')?.textContent).toContain('HomeBudget');
    expect(compiled.querySelector('.login-link')?.textContent).toContain('Войти');
  });

  it('should render navigation for authenticated users', async () => {
    localStorage.setItem(authStorageKey, 'jwt-token');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.nav')?.textContent).toContain('Главная');
    expect(compiled.querySelector('.logout-button')?.textContent).toContain('Выйти');
  });
});
