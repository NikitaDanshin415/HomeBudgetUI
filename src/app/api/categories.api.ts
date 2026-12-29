import { Injectable, inject } from '@angular/core';
import { forkJoin } from 'rxjs';
import { Category, CategoryType } from '../models/category.model';
import { BudgetHttp } from './budget-http';

@Injectable({ providedIn: 'root' })
export class CategoriesApi {
  private readonly budget = inject(BudgetHttp);

  getAll() {
    return forkJoin({
      income: this.budget.get<Category[]>('income-categories'),
      spend: this.budget.get<Category[]>('spend-categories'),
    });
  }

  create(type: CategoryType, name: string) {
    return this.budget.post(type + '-categories', { name }, {});
  }

  archive(type: CategoryType, id: string) {
    return this.budget.toggleArchive(type + '-categories', id);
  }
}
