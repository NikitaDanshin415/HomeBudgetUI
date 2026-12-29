export type Currency = 'RUB' | 'USD' | 'EUR';

export interface Wallet {
  id: string;
  name: string;
  balance: string;
  currency: Currency;
  archived: boolean;
}
