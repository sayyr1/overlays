import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ConsoleGraphics from './ConsoleGraphics';

const setup = (props = {}) => {
  const prepare = jest.fn(), control = jest.fn();
  const Host = () => { const [group, setGroup] = useState(''); return <ConsoleGraphics snapshot={{}} now={0} deck={[['estadisticas', 'Estadísticas', 'main'], ['gol', 'Gol', 'event']]} stateOf={() => ''} prepare={prepare} cues={[]} actions={{ control }} airItems={[]} api={jest.fn()} group={group} onGroup={setGroup} {...props} />; };
  render(<Host />);
  return { prepare, control };
};

test('Pantallas reúne los momentos del partido en orden y la información, y solo prepara', () => {
  const { prepare, control } = setup();
  expect(screen.queryByRole('button', { name: 'Escenas' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pantallas' }));
  const moments = within(screen.getByRole('region', { name: 'Momento del partido' }));
  expect(moments.getAllByRole('button').map(button => button.textContent)).toEqual(['Inicio', 'En juego', 'Medio tiempo', 'Segundo tiempo', 'Final']);
  fireEvent.click(moments.getByRole('button', { name: /Medio tiempo/ }));
  expect(prepare).toHaveBeenCalledWith(['preset_descanso', 'Medio tiempo', 'preset'], { preset: 'descanso' });
  expect(within(screen.getByRole('region', { name: 'Información' })).getByRole('button', { name: /Estadísticas/ })).toBeInTheDocument();
  expect(control).not.toHaveBeenCalled();
});
test('un momento al aire se marca en su tecla y en su pestaña, y tocarlo lo retira', () => {
  const { prepare } = setup({ stateOf: id => id === 'descanso' ? 'air' : '' });
  expect(screen.getByRole('button', { name: /Jugadas/ })).not.toHaveAccessibleName(/al aire/);
  fireEvent.click(screen.getByRole('button', { name: /Pantallas.*al aire/ }));
  fireEvent.click(screen.getByRole('button', { name: /Medio tiempo.*Al aire/ }));
  expect(prepare).toHaveBeenCalledWith(['descanso', 'Medio tiempo', 'main']);
});
