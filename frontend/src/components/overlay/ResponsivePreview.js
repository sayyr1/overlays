import React, { useEffect, useRef, useState } from 'react';
import OverlayComposition from './OverlayComposition';

export default function ResponsivePreview({ snapshot, className = '' }) {
  const frame = useRef(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1920));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={frame} className={`responsive-preview ${className}`}>
    <div style={{ width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
      <OverlayComposition snapshot={snapshot} preview />
    </div>
  </div>;
}
