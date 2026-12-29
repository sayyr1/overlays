import React, { useEffect, useRef, useState } from 'react';
import ControlIcon from '../overlay/ControlIcon';
import ResponsivePreview from '../overlay/ResponsivePreview';

export function Pad({ icon, image, label, detail, state = '', className = '', ...props }) {
  return <button type="button" className={`c-pad ${state ? `is-${state}` : ''} ${className}`} {...props}>
    {image ? <img src={image} alt="" /> : <ControlIcon name={icon} />}
    <span className="c-pad-text"><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
  </button>;
}

// Destructive keys need a sustained press. Assistive technology sends a click without pointer: it confirms instead.
export function HoldPad({ onHold, detail = 'Mantén pulsado', question, as: Tag = Pad, ...props }) {
  const timer = useRef(null);
  const [holding, setHolding] = useState(false);
  const cancel = () => { clearTimeout(timer.current); timer.current = null; setHolding(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return <Tag {...props} className={`c-hold ${holding ? 'is-holding' : ''}`} detail={holding ? 'Sigue pulsando…' : detail}
    onPointerDown={() => { if (props.disabled) return; cancel(); setHolding(true); timer.current = setTimeout(() => { cancel(); onHold(); }, 700); }}
    onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onContextMenu={event => event.preventDefault()}
    onClick={event => { if (event.detail === 0 && window.confirm(question)) onHold(); }} />;
}

export function Monitor({ kind, label, snapshot, live, empty, onOpen }) {
  const title = kind === 'preview' ? 'Previa' : live ? 'Al aire' : 'Sin salida';
  return <button type="button" className={`c-monitor is-${kind} ${kind === 'program' && live ? 'is-live' : ''}`} aria-label={`${title}: ${label || empty}`} onClick={onOpen} disabled={!onOpen}>
    <span className="c-monitor-bar"><b>{title}</b><span>{label}</span></span>
    <span className="c-monitor-screen" aria-hidden="true">{snapshot ? <ResponsivePreview snapshot={snapshot} /> : <span className="c-monitor-empty">{empty}</span>}</span>
  </button>;
}

export function Segments({ label, options, value, onChange, disabled }) {
  return <div className="c-segments" role="group" aria-label={label}>{options.map(([key, text, live]) => <button type="button" key={key} disabled={disabled} aria-pressed={value === key} onClick={() => onChange(key)}>{text}{live && <i role="img" aria-label=", al aire" />}</button>)}</div>;
}

export function Sheet({ title, subtitle, onClose, children, color }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    return () => previous?.focus?.();
  }, []);
  // A focused button that gets disabled drops the focus on the page, where the next key would reach the shortcuts.
  useEffect(() => {
    const keep = event => {
      if (!ref.current || ref.current.contains(event.target)) return;
      event.stopPropagation();
      if (event.key === 'Escape') close.current();
      if (event.key === 'Tab') { event.preventDefault(); ref.current.focus(); }
    };
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, []);
  // Dashboard shortcuts listen on window: Escape here must not touch the output.
  const onKeyDown = event => {
    event.stopPropagation();
    if (event.key === 'Escape') return close.current();
    if (event.key !== 'Tab') return;
    const items = [...ref.current.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')];
    const edge = event.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement === edge || (event.shiftKey && document.activeElement === ref.current)) { event.preventDefault(); (event.shiftKey ? items[items.length - 1] : items[0])?.focus(); }
  };
  return <div className="c-sheet-backdrop" onClick={onClose} onKeyDown={onKeyDown}>
    <section ref={ref} className="c-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} style={color ? { borderTopColor: color } : undefined} onClick={event => event.stopPropagation()}>
      <header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="c-quiet c-close" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {children}
    </section>
  </div>;
}
