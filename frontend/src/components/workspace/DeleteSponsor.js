import React from 'react';
import DeleteDialog from './DeleteDialog';

export default function DeleteSponsor({ sponsor, api, onDeleted, onClose }) {
  const events = new Set([sponsor.tournament, ...(sponsor.assignments || []).map(item => item.tournament)].filter(Boolean).map(String)).size;
  return <DeleteDialog title={`Eliminar ${sponsor.name}`} confirm="Eliminar auspiciante" onDelete={() => api(`/sponsors/${sponsor._id}`, { method: 'DELETE' })} onDeleted={onDeleted} onClose={onClose}>
    Se borrará la marca con sus datos comerciales. {events ? `Dejará de aparecer en ${events === 1 ? '1 evento' : `${events} eventos`}. ` : ''}No se puede deshacer. Sus videos y piezas siguen en la biblioteca de archivos.
  </DeleteDialog>;
}
