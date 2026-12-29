import React from 'react';
import { render, screen } from '@testing-library/react';
import MatchPicker from './MatchPicker';

const team = name => ({ name });
const item = (id, home, away, extra) => ({ _id: id, homeTeam: team(home), awayTeam: team(away), ...extra });
const setup = props => render(<MatchPicker matches={[]} match={null} effects={[]} onActivate={jest.fn()} onConfigure={jest.fn()} onClose={jest.fn()} {...props} />);
const rows = () => screen.getAllByRole('button').filter(button => button.hasAttribute('aria-pressed')).map(button => button.textContent);

test('primero lo que se puede jugar, al final lo terminado, y con fecha antes que sin fecha', () => {
  setup({ matches: [
    item('a', 'Sin', 'Fecha', { status: 'programado' }),
    item('b', 'Ya', 'Jugado', { status: 'finalizado', score: { home: 2, away: 1 }, scheduledAt: '2026-01-01T10:00:00Z' }),
    item('c', 'Tarde', 'Dos', { status: 'programado', scheduledAt: '2026-01-02T18:00:00Z' }),
    item('d', 'Tarde', 'Uno', { status: 'programado', scheduledAt: '2026-01-02T15:00:00Z' }),
    item('e', 'En', 'Juego', { status: 'en_vivo', score: { home: 0, away: 3 }, scheduledAt: '2026-01-03T10:00:00Z' }),
  ] });
  expect(rows().map(row => row.replace(/(En juego|Por empezar|Finalizado).*/, ''))).toEqual(['En 0 - 3 Juego', 'Tarde vs Uno', 'Tarde vs Dos', 'Sin vs Fecha', 'Ya 2 - 1 Jugado']);
});

test('distingue cargando, sin partidos y sin otro partido', () => {
  const view = setup({ matches: null });
  expect(screen.getByRole('status')).toHaveTextContent('Cargando partidos…');
  view.unmount();
  const empty = setup();
  expect(screen.getByText('Este evento aún no tiene partidos.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Crear o editar partidos/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Elige un partido' })).not.toBeInTheDocument();
  empty.unmount();
  setup({ matches: [item('m', 'Uno', 'Dos')], match: { id: 'm', homeTeam: team('Uno'), awayTeam: team('Dos') } });
  expect(screen.getByText('Este evento no tiene otro partido.')).toBeInTheDocument();
});
