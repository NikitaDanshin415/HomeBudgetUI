export interface Category {
  id: string;
  name: string;
  archived: boolean;
}

export type CategoryType = 'income' | 'spend';
