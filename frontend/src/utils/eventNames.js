// The history stores internal types; the operator reads them to decide what to undo.
const names = {
  gol: 'Gol', penal_convertido: 'Penal anotado', penal_fallado: 'Penal fallado', penalty_missed: 'Penal fallado', tarjeta_amarilla: 'Tarjeta amarilla', tarjeta_roja: 'Tarjeta roja', substitution: 'Cambio', injury: 'Lesión',
  correccion_marcador: 'Marcador corregido', correccion_tarjeta: 'Tarjetas corregidas', correccion_penales: 'Penales corregidos', actualizacion_estadistica: 'Estadística',
  clock_start: 'Reloj iniciado', clock_pause: 'Reloj en pausa', clock_reset: 'Reloj a 00:00', clock_add: 'Reloj corregido', correccion_cronometro: 'Reloj corregido',
  cambio_periodo: 'Cambio de período', added_time: 'Tiempo añadido', graphic: 'Gráfico',
};

export function eventName(event, graphics = {}) {
  const type = event?.type || '';
  const graphic = type.replace(/^(grafico|rotulo|preset)_/, '');
  const name = names[type] || graphics[type] || graphics[graphic] || graphic.replace(/_/g, ' ') || 'Acción';
  const team = event?.team?.shortName || event?.team?.name;
  return team ? `${name} de ${team}` : name;
}
