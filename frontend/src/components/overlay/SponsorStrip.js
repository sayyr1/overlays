import React from 'react';
import { visibleOn } from '../../utils/teamColor';

const icons = {
  location: 'M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z',
  phone: 'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02Z',
  url: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8 8 0 0 1 18.9 8ZM12 4c.83 1.2 1.48 2.53 1.91 4h-3.82c.43-1.47 1.08-2.8 1.91-4ZM4.3 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4Zm.8 2h2.95c.32 1.25.78 2.45 1.38 3.56A8 8 0 0 1 5.1 16Zm2.95-8H5.1a8 8 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.05 8ZM12 20a14 14 0 0 1-1.91-4h3.82A14 14 0 0 1 12 20Zm2.34-6H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4Zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8 8 0 0 1-4.33 3.56ZM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4Z',
};
const contacts = brand => [
  ['location', brand.location],
  ['phone', brand.phone],
  ['url', brand.url?.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')],
].filter(([, value]) => value);

// Halfway through, the headline gives way to the message. A short piece keeps the headline: there is no time to read both.
const readable = 8;

// The logo strip, for the rotation and for the permanent layer. `elapsed` and `duration` are seconds of this piece.
export default function SponsorStrip({ brand, elapsed = 0, duration = 0 }) {
  const background = brand.backgroundColor || '#101720';
  const details = contacts(brand);
  // An address may take two lines. When the rest does not fit in one, everything gets smaller instead of losing digits.
  const dense = details.some(([field, value]) => value.length > (field === 'location' ? 74 : 36));
  const message = Boolean(brand.description) && (!brand.headline || (duration >= readable && elapsed >= duration / 2));
  return (
    <section
      className={`tv-ad-logo ${details.length ? 'tv-ad-with-contact' : ''}`}
      style={{ '--ad-bg': background, '--ad-text': visibleOn(brand.textColor || '#ffffff', background, 4.5), '--ad-accent': visibleOn(brand.accentColor || '#e0b84d', background, 4.5) }}
    >
      <div className="tv-ad-mark" key={`mark-${brand.id}`}>{brand.secureUrl ? <img src={brand.secureUrl} alt="" /> : <b>{brand.name.slice(0, 2).toUpperCase()}</b>}</div>
      <div className="tv-ad-copy" key={`copy-${brand.id}-${message}`}>
        {message ? <>
          <span className="tv-ad-kicker">{brand.name}</span>
          <p data-long={brand.description.length > 120 || undefined}>{brand.description}</p>
        </> : <>
          <span className="tv-ad-kicker">{brand.category || 'Auspiciante'}</span>
          <strong data-long={brand.name.length > 30 || undefined}>{brand.name}</strong>
          {brand.headline && <b data-long={brand.headline.length > 55 || undefined}>{brand.headline}</b>}
        </>}
      </div>
      {details.length > 0 && <ul className={`tv-ad-contact ${dense ? 'tv-ad-dense' : ''}`} key={`contact-${brand.id}`}>
        {details.map(([field, value]) => <li key={field}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[field]} /></svg><span>{value}</span></li>)}
      </ul>}
    </section>
  );
}
