import React from 'react';
import DeleteDialog from './DeleteDialog';
import { matchName, matchStates } from '../console/MatchPicker';

export default function DeleteMatch({ match, api, onDeleted, onClose }) {
  // Two matches can have the same teams: these details tell them apart.
  const detail = [`${match.score?.home || 0} - ${match.score?.away || 0}`, matchStates[match.status] || matchStates.programado, match.round, match.stadium].filter(Boolean).join(' · ');
  return <DeleteDialog title={`Eliminar ${matchName(match)}`} detail={detail} confirm="Eliminar partido" onDelete={() => api(`/matches/${match._id}`, { method: 'DELETE' })} onDeleted={onDeleted} onClose={onClose}>
    Se borrarán el marcador, las alineaciones y el historial de este partido. No se puede deshacer. Los equipos y jugadores se conservan.
  </DeleteDialog>;
}
