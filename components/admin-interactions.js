'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Check, Copy, LoaderCircle } from 'lucide-react';

export function AdminSubmit({ children, secondary = false, ...props }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={secondary ? 'admin-secondary' : 'admin-primary'} disabled={pending} {...props}>
    {pending && <LoaderCircle size={16} className="admin-spinner" aria-hidden="true"/>}{children}
  </button>;
}

export function CopyValue({ value, label, iconOnly = false }) {
  const [result, setResult] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult('Copied');
    } catch { setResult('Select the value to copy it'); }
  }
  return <div className="admin-copy">
    <button type="button" className="admin-secondary" onClick={copy} aria-label={label} title={label}>
      {result === 'Copied' ? <Check size={15}/> : <Copy size={15}/>}
      {!iconOnly && <span>{label}</span>}
    </button>
    {result && <span className="admin-copy-feedback" role="status">{result}</span>}
  </div>;
}

export function ShipmentFields({ shipment }) {
  const [untracked, setUntracked] = useState(Boolean(shipment?.untracked));
  return <>
    <label>Delivery method<select name="delivery_mode" value={untracked ? 'untracked' : 'tracked'} onChange={event => setUntracked(event.target.value === 'untracked')}>
      <option value="tracked">Tracked shipment</option><option value="untracked">Untracked delivery</option>
    </select></label>
    <div className="form-pair">
      <label>Carrier{untracked ? ' (optional)' : ''}<input name="carrier" required={!untracked} maxLength={80} placeholder="Royal Mail, DPD, Evri…" defaultValue={shipment?.carrier || ''}/></label>
      <label>Service (optional)<input name="service" maxLength={80} placeholder="Tracked 48, Standard…" defaultValue={shipment?.service || ''}/></label>
    </div>
    <div hidden={untracked} className="shipment-tracked-fields">
      <label>Tracking ID<input name="tracking_number" required={!untracked} disabled={untracked} maxLength={100} placeholder="Enter the carrier’s tracking ID" defaultValue={shipment?.tracking_number || ''}/></label>
      <label>Tracking link (optional)<input name="tracking_url" type="url" disabled={untracked} maxLength={500} placeholder="https://…" defaultValue={shipment?.tracking_url || ''}/></label>
    </div>
  </>;
}
