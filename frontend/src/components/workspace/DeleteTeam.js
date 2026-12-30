import React, { useEffect, useState } from 'react';
import DeleteDialog from './DeleteDialog';

export default function DeleteTeam({ team, api, onDeleted, onClose }) {
  const [players, setPlayers] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => { let alive = true; api(`/players?team=${team._id}`).then(list => { if (alive) setPlayers(list.length); }).catch(() => { if (alive) setFailed(true); }); return () => { alive = false; }; }, [api, team._id]);
  const loss = players === 1 ? 'Se borrará el equipo con su jugador registrado.' : players ? `Se borrará el equipo con sus ${players} jugadores registrados.` : 'Se borrará el equipo. No tiene jugadores registrados.';
  return <DeleteDialog title={`Eliminar ${team.name}`} confirm={players ? 'Eliminar equipo y jugadores' : 'Eliminar equipo'} disabled={players === null}
    onDelete={() => api(`/teams/${team._id}`, { method: 'DELETE', body: JSON.stringify({ players }) })} onDeleted={onDeleted} onClose={onClose}>
    {failed ? 'No se pudo comprobar cuántos jugadores tiene. Cierra e intenta de nuevo.' : players === null ? 'Comprobando sus jugadores…' : `${loss} También saldrá de los eventos donde esté asignado. No se puede deshacer.`}
  </DeleteDialog>;
}
