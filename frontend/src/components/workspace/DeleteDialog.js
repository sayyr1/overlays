import React, { useEffect, useState } from 'react';

// `onDelete` must reject when the server refuses: the reason stays visible and nothing closes.
export default function DeleteDialog({ title, detail, confirm, disabled, onDelete, onDeleted, onClose, children }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    const close = event => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [busy, onClose]);
  const remove = async () => {
    setBusy(true); setError('');
    try { await onDelete(); }
    catch (e) { setError(e.message); setBusy(false); return; }
    onDeleted();
  };
  return <div className="ws delete-event-backdrop"><section className="delete-event-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title">
    <h2 id="delete-dialog-title">{title}</h2>
    {detail && <p className="delete-event-name">{detail}</p>}
    <p>{children}</p>
    {error && <p className="brand-error" role="alert">{error}</p>}
    <div className="delete-event-actions"><button type="button" className="outline" autoFocus disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="danger" disabled={busy || disabled} onClick={remove}>{busy ? 'Eliminando…' : confirm}</button></div>
  </section></div>;
}
