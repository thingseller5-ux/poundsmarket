'use client';

import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';

export function SupportForm() {
  const [status, setStatus] = useState(null);
  const [pending, setPending] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    setStatus(null);
    try {
      const response = await fetch('/api/support', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      const data = await response.json();
      setStatus(data);
      if (response.ok) form.reset();
    } catch { setStatus({ error: 'Could not send your request. Try again.' }); }
    finally { setPending(false); }
  }
  return <form className="surface checkout-form support-form" onSubmit={submit}>
    <h2>Send a support request</h2>
    <div className="form-pair"><label>Name<input name="name" autoComplete="name" required maxLength={100}/></label>
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={200}/></label></div>
    <div className="form-pair"><label>Topic<select name="topic" required defaultValue="Order help">
      {['Order help', 'Delivery', 'Cancellation', 'Product question', 'Accessibility', 'Other'].map(topic => <option key={topic}>{topic}</option>)}
    </select></label><label>Order reference (optional)<input name="order" placeholder="PM-…" maxLength={25}/></label></div>
    <label>Message<textarea name="message" rows={6} minLength={10} maxLength={2000} required/></label>
    <button className="primary-button" disabled={pending}>{pending ? 'Sending…' : 'Send request'} <ArrowRight size={17}/></button>
    {status?.id && <p className="support-success" role="status"><Check size={17}/> Request saved. Your reference is <strong>{status.id}</strong>.</p>}
    {status?.error && <p className="alert" role="alert">{status.error}</p>}
  </form>;
}
