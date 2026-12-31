import Link from 'next/link';
import { ArrowLeft, BadgePercent, ChevronRight, Plus } from 'lucide-react';
import { mutate } from '@/app/admin/actions';
import { AdminSubmit } from '@/components/admin-interactions';
import { all } from '@/lib/db';
import { money } from '@/lib/format';
import { promotionStatus } from '@/lib/promotions';

const discountLabel = promotion => promotion.kind === 'percent' ? `${promotion.amount}% off` : `${money(promotion.amount)} off`;
const schedule = promotion => !promotion.starts_on && !promotion.ends_on ? 'Always available' :
  [promotion.starts_on && `From ${promotion.starts_on}`, promotion.ends_on && `Until ${promotion.ends_on}`].filter(Boolean).join(' · ');

export async function AdminPromotions() {
  const promotions = await all(`SELECT p.*, (SELECT COUNT(*) FROM orders o WHERE o.coupon_code=p.code
      AND o.status NOT IN ('Cancelled','Awaiting payment')) AS uses
    FROM promotions p ORDER BY p.active DESC,p.id DESC`);
  return <>
    <header className="admin-page-heading"><div><div><h1>Promotions</h1><p>Manage codes shoppers can apply to their basket.</p></div>
      <Link href="/admin/promotions/new" className="admin-primary"><Plus size={17}/> Create promo code</Link></div></header>
    <section className="admin-panel">
      <div className="admin-table-frame" tabIndex={0} role="region" aria-label="Promotion codes">
        <table className="admin-table order-queue-table">
          <thead><tr>{['Code', 'Discount', 'Minimum basket', 'Schedule', 'Status', 'Orders'].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
          <tbody>{promotions.map(promotion => {
            const status = promotionStatus(promotion);
            return <tr key={promotion.id}><td><Link href={`/admin/promotions/${promotion.id}`} className="admin-text-link mono">{promotion.code}</Link>
              <small>{promotion.name}</small></td><td>{discountLabel(promotion)}</td><td>{promotion.minimum ? money(promotion.minimum) : '—'}</td>
              <td>{schedule(promotion)}</td><td><span className={`status ${status === 'Active' ? 'paid' : status === 'Scheduled' ? 'pending' : ''}`}>{status}</span></td>
              <td><Link className="admin-text-link" href={`/admin/orders?q=${encodeURIComponent(promotion.code)}`}>{promotion.uses} <ChevronRight size={14}/></Link></td></tr>;
          })}{!promotions.length && <tr><td colSpan={6} className="admin-table-empty">Create a promo code to offer a discount at checkout.</td></tr>}</tbody>
        </table>
      </div>
    </section>
  </>;
}

export function AdminPromotionEditor({ promotion }) {
  return <>
    <div className="admin-back"><Link href="/admin/promotions"><ArrowLeft size={16}/> Back to promotions</Link></div>
    <header className="admin-page-heading"><h1>{promotion ? promotion.code : 'Create promo code'}</h1>
      <p>{promotion ? promotion.name : 'Set the discount and when customers can use it.'}</p></header>
    <section className="admin-panel admin-edit-panel fulfilment-panel">
      <div className="fulfilment-panel-title"><h2><BadgePercent size={20}/> Promotion details</h2></div>
      <form className="admin-edit-form" action={mutate.bind(null, 'promotions', promotion?.id || null, null)}>
        <div className="form-pair">
          <label>Code<input required name="code" readOnly={Boolean(promotion)} defaultValue={promotion?.code} maxLength={24} placeholder="WELCOME10" autoComplete="off"/></label>
          <label>Internal name<input required name="name" defaultValue={promotion?.name} maxLength={100} placeholder="Welcome offer"/></label>
        </div>
        <div className="form-pair">
          <label>Discount type<select name="kind" defaultValue={promotion?.kind || 'percent'}><option value="percent">Percentage (%)</option>
            <option value="fixed">Fixed amount (£)</option></select></label>
          <label>Discount amount<input name="amount" type="number" min="0.01" step="0.01" required defaultValue={promotion ? promotion.kind === 'fixed' ? (promotion.amount / 100).toFixed(2) : promotion.amount : ''}/></label>
        </div>
        <label>Minimum basket subtotal (£)<input name="minimum" type="number" min="0" step="0.01" defaultValue={promotion?.minimum ? (promotion.minimum / 100).toFixed(2) : ''} placeholder="No minimum"/></label>
        <div className="form-pair"><label>Start date (optional)<input type="date" name="starts_on" defaultValue={promotion?.starts_on}/></label>
          <label>End date (optional)<input type="date" name="ends_on" defaultValue={promotion?.ends_on}/></label></div>
        <p className="muted">Start and end dates are inclusive and use UTC. Codes apply to merchandise, with one code per order.</p>
        <label className="admin-check"><input type="checkbox" name="active" defaultChecked={promotion ? Boolean(promotion.active) : true}/> Enable this code</label>
        <div className="admin-editor-actions"><AdminSubmit>Save promo code</AdminSubmit><Link href="/admin/promotions" className="admin-secondary">Cancel</Link></div>
      </form>
    </section>
  </>;
}
