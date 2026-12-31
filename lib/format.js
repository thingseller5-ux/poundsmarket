const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export const money = (pence) => pounds.format(pence / 100);
export const shipping = (subtotal) => subtotal >= 5000 ? 0 : 395;
export const slugify = (name) => name.toLowerCase().trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const statuses = ['Placed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
