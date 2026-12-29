import { Component, computed, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CategoriesApi } from '../../api/categories.api';
import { Category, CategoryType } from '../../models/category.model';
import { Mutation, PageData } from '../../services/request-state';
import { nameValidator } from '../../shared/validators';

@Component({
  selector: 'app-categories',
  imports: [ReactiveFormsModule],
  templateUrl: './categories.html',
})
export class Categories implements OnInit {
  private readonly api = inject(CategoriesApi);
  readonly list = new PageData<Record<CategoryType, Category[]>>();
  readonly save = new Mutation();
  readonly busy = computed(() => this.save.pending() || !this.list.data());
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', nameValidator],
    type: ['spend' as CategoryType, Validators.required],
  });
  readonly groups = computed(() =>
    (['income', 'spend'] as const).map((type) => ({
      type,
      title: type === 'income' ? 'Доходы' : 'Расходы',
      categories: [...(this.list.data()?.[type] ?? [])].sort(
        (a, b) => Number(a.archived) - Number(b.archived),
      ),
    })),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.save.error.set(null);
    this.list.load(this.api.getAll(), 'Не удалось загрузить категории.');
  }

  add(): void {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, type } = this.form.getRawValue();
    this.save.run(this.api.create(type, name.trim()), 'Не удалось создать категорию.', () => {
      this.form.controls.name.reset();
      this.load();
    });
  }

  archive(type: CategoryType, id: string): void {
    if (this.busy()) return;
    this.save.run(this.api.archive(type, id), 'Не удалось изменить статус категории.', () =>
      this.load(),
    );
  }
}
