import { money } from './format.js';
import { one } from './storage.js';

export const promoCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
export const promoPattern = /^[A-Z0-9][A-Z0-9-]{2,23}$/;
export const todayUTC = () => new Date().toISOString().slice(0, 10);

export function promotionStatus(record, today = todayUTC()) {
  if (!record.active) return 'Disabled';
  if (record.starts_on && record.starts_on > today) return 'Scheduled';
  if (record.ends_on && record.ends_on < today) return 'Expired';
  return 'Active';
}

export async function quotePromotion(value, subtotal) {
  const code = promoCode(value);
  if (!code) return { code: '', discount: 0 };
  const promotion = promoPattern.test(code) ? await one('SELECT * FROM promotions WHERE code=?', code) : null;
  if (!promotion || promotionStatus(promotion) !== 'Active') return { code, discount: 0, error: 'This promo code is unavailable.' };
  if (subtotal < promotion.minimum) return { code, discount: 0, error: `This code requires a subtotal of ${money(promotion.minimum)}.` };
  const amount = promotion.kind === 'percent' ? Math.round(subtotal * promotion.amount / 100) : promotion.amount;
  return { code, discount: Math.min(subtotal, amount) };
}
