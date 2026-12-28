import React, { useEffect, useRef, useState } from 'react';
import { prepareLogo } from '../../utils/prepareLogo';

export async function uploadEventLogo(file, apiBase, folder = 'eventos') {
  if (!file?.size) return null;
  const body = new FormData(); body.append('file', await prepareLogo(file)); body.append('folder', folder);
  const response = await fetch(`${apiBase}/api/sports/upload`, { method: 'POST', credentials: 'include', body });
  const data = await response.json().catch(() => ({}));
  if (response.status === 413) throw new Error('El servidor rechazó la imagen por su tamaño. Guárdala más pequeña e intenta de nuevo.');
  if (!response.ok) throw new Error(data.message || 'No se pudo subir el logo. Intenta nuevamente.');
  return data;
}
export default function EventLogoField({ onPreview }) {
  const [preview, setPreview] = useState(''), [error, setError] = useState('');
  const input = useRef(null), reader = useRef(null);
  useEffect(() => { onPreview?.(preview); }, [preview, onPreview]);
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => { reader.current?.abort(); setPreview(''); setError(''); };
    form?.addEventListener('reset', reset);
    return () => { reader.current?.abort(); form?.removeEventListener('reset', reset); };
  }, []);
  const change = async event => {
    reader.current?.abort(); setPreview(''); setError('');
    const file = event.target.files?.[0]; if (!file) return;
    const element = event.target;
    try {
      const ready = await prepareLogo(file);
      if (element.files?.[0] !== file) return;
      const next = new FileReader(); reader.current = next;
      next.onload = () => setPreview(String(next.result)); next.readAsDataURL(ready);
    } catch (e) { if (element.files?.[0] === file) { setError(e.message); element.value = ''; } }
  };
  return <section className="event-logo-field"><label className="brand-upload">Logo del evento (opcional)<input ref={input} aria-label="Logo del evento (opcional)" type="file" name="eventLogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={change} /><small>PNG, JPG, WebP o SVG. Si pesa mucho, lo reducimos por ti. Mejor con fondo transparente.</small></label>{error && <p role="alert" className="brand-error">{error}</p>}{preview && <div className="event-logo-preview"><img src={preview} alt="Vista previa del logo del evento" /><button className="outline" type="button" onClick={() => { reader.current?.abort(); input.current.value = ''; setPreview(''); setError(''); }}>Quitar logo</button></div>}<p>Se guarda con el evento y se utiliza automáticamente en sus overlays. Puedes cambiarlo después en Marca y tema.</p></section>;
}
