import { teamColor, textOn, visibleOn } from './teamColor';

test('un color de equipo ausente o inválido usa el de reserva', () => {
  expect(teamColor({ primaryColor: '#315b96' }, '#4478AE')).toBe('#315b96');
  expect(teamColor({ primaryColor: 'azul' }, '#4478AE')).toBe('#4478AE');
  expect(teamColor(null, '#4478AE')).toBe('#4478AE');
});
test('el texto sobre un color del evento siempre contrasta', () => {
  expect(textOn('#F2B705')).toBe('#101c2a');
  expect(textOn('#24164E')).toBe('#ffffff');
  expect(textOn(undefined)).toBe('#101c2a');
});
test('un color oscuro se aclara sobre la placa y uno visible no cambia', () => {
  expect(visibleOn('#f2b705', '#101c2a')).toBe('#f2b705');
  expect(visibleOn('#101c2a', '#101c2a')).not.toBe('#101c2a');
  expect(visibleOn('#ffffff', '#ffffff')).not.toBe('#ffffff');
});
