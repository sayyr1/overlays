import React from 'react';
import { render, screen } from '@testing-library/react';
import OverlayComposition, { graphicTeam, statShare } from './OverlayComposition';
import { previewSnapshot } from './previewFixture';

test('el paquete deportivo conserva los colores del evento y distingue ambos equipos', () => {
  const { container, rerender } = render(<OverlayComposition snapshot={previewSnapshot} />);
  const root = container.querySelector('.tv-overlay-root');
  expect(root).toHaveClass('tv-sports');
  expect(root.style.getPropertyValue('--primary')).toBe(previewSnapshot.tournament.colors.primary);
  const teams = container.querySelectorAll('.tv-team-side');
  expect(teams[0].style.getPropertyValue('--team-color')).toBe(previewSnapshot.match.homeTeam.primaryColor);
  expect(teams[1].style.getPropertyValue('--team-color')).toBe(previewSnapshot.match.awayTeam.primaryColor);
  rerender(<OverlayComposition snapshot={{ mode: 'general', tournament: {}, graphics: {} }} />);
  expect(container.querySelector('.tv-overlay-root')).not.toHaveClass('tv-sports');
});
test('las barras de estadísticas corresponden a los valores del partido y son neutrales sin datos', () => {
  expect(statShare(58, 42)).toBe(58);
  expect(statShare(12, 8)).toBe(60);
  expect(statShare(0, 0)).toBe(50);
  expect(statShare(undefined, undefined)).toBe(50);
  expect(statShare(-1, 10)).toBe(0);
  expect(statShare(Infinity, 10)).toBe(0);
  const { container } = render(<OverlayComposition snapshot={{ ...previewSnapshot, graphics: { main: { type: 'estadisticas' } } }} />);
  expect(container.querySelector('.tv-stat-board p').style.getPropertyValue('--home-share')).toBe('58%');
});

const football = {
  ...previewSnapshot,
  tournament: { ...previewSnapshot.tournament, logo: { secureUrl: '/campeonato.png' } },
  match: { ...previewSnapshot.match,
    homeTeam: { ...previewSnapshot.match.homeTeam, crest: { secureUrl: '/local.png' } },
    awayTeam: { ...previewSnapshot.match.awayTeam, crest: { secureUrl: '/visitante.png' } },
  },
};
test.each(['alineacion_local', 'formacion_local', 'alineacion_visitante', 'formacion_visitante'])('la plantilla %s utiliza el escudo de su equipo y el logo del campeonato', type => {
  const home = type.endsWith('local');
  const { container } = render(<OverlayComposition snapshot={{ ...football, graphics: { main: { type } } }} />);
  expect(container.querySelector('.tv-lineup-identity img')).toHaveAttribute('src', home ? '/local.png' : '/visitante.png');
  expect(container.querySelector('.tv-event-mark')).toHaveAttribute('src', '/campeonato.png');
});
test.each(['estadisticas', 'tabla_vivo'])('la plantilla %s reutiliza ambos escudos', type => {
  const { container } = render(<OverlayComposition snapshot={{ ...football, graphics: { main: { type } } }} />);
  const images = container.querySelectorAll(type === 'tabla_vivo' ? '.tv-match-showcase-crest img' : '.tv-match-identity img');
  expect(images[0]).toHaveAttribute('src', '/local.png'); expect(images[1]).toHaveAttribute('src', '/visitante.png');
});
test.each(['gol', 'yellow_card', 'red_card', 'substitution', 'rotulo_jugador', 'rotulo_entrenador'])('la jugada %s conserva la identidad del equipo elegido', type => {
  const { container } = render(<OverlayComposition snapshot={{ ...football, graphics: { temporary: { type, data: { team: 'away', playerName: 'Jugador visitante' } } } }} />);
  expect(container.querySelector('.tv-team-event-crest')).toHaveAttribute('src', '/visitante.png');
  expect(container).toHaveTextContent('Jugador visitante');
  expect(container).toHaveTextContent(football.match.awayTeam.shortName);
});
test('el gol por lado y los equipos sin imagen usan la identidad del partido sin adivinar equipos desconocidos', () => {
  const match = { ...football.match, homeTeam: { ...football.match.homeTeam, crest: null } };
  const { container, rerender } = render(<OverlayComposition snapshot={{ ...football, match, graphics: { temporary: { type: 'gol', data: { side: 'home' } } } }} />);
  expect(container.querySelector('.tv-team-event-crest').src).toMatch(/^data:image\/svg\+xml/);
  expect(container).toHaveTextContent(match.homeTeam.shortName);
  expect(graphicTeam({ data: { team: 'unknown', side: 'home' } }, match)).toBeNull();
  rerender(<OverlayComposition snapshot={{ ...football, graphics: { temporary: { type: 'gol', data: { side: 'away' } } } }} />);
  expect(container.querySelector('.tv-team-event-crest')).toHaveAttribute('src', '/visitante.png');
});

test.each(['presentacion', 'estadisticas', 'alineacion_local', 'gol'])('el logo del evento se reutiliza en el gráfico deportivo %s', type => {
  const logo = '/logo-del-evento.png';
  const { container } = render(<OverlayComposition snapshot={{ ...previewSnapshot, tournament: { ...previewSnapshot.tournament, logo: { secureUrl: logo } }, graphics: { main: { type, data: {} } } }} />);
  expect(container.querySelector('.tv-event-mark')).toHaveAttribute('src', logo);
});
test.each(['opening', 'speaker', 'announcement'])('el logo del evento se reutiliza en la plantilla general %s', type => {
  render(<OverlayComposition snapshot={{ mode: 'general', tournament: { name: 'Mi evento', logo: { secureUrl: '/mi-logo.png' } }, graphics: { main: { type: `broadcast_${type}`, data: { title: 'Texto' } } } }} />);
  expect(screen.getByAltText('Logo de Mi evento')).toHaveAttribute('src', '/mi-logo.png');
});

test('la salida sin partido o sin auspiciantes no emite instrucciones del panel', () => {
  const { rerender, container } = render(<OverlayComposition snapshot={null} />);
  expect(container).not.toHaveTextContent('Esperando partido activo');
  rerender(<OverlayComposition snapshot={{ ...previewSnapshot, sponsors: [], graphics: { sponsorBugVisible: true } }} />);
  expect(container).not.toHaveTextContent('Configura auspiciantes');
  expect(container.querySelector('.tv-ad-logo')).toBeNull();
});

test.each(['presentacion', 'descanso', 'resultado_final', 'estadisticas', 'alineacion_local'])('la placa %s muestra los datos del partido', (type) => {
  const { container } = render(<OverlayComposition preview snapshot={{ ...previewSnapshot, graphics: { main: { id: 'demo', type } } }} />);
  expect(container).toHaveTextContent('Deportivo del Norte');
});

test('el marcador usa tiempo real y los eventos conviven con un rótulo', () => {
  const { container } = render(<OverlayComposition preview snapshot={{ ...previewSnapshot, graphics: {
    ...previewSnapshot.graphics, sponsorBugVisible: true,
    temporary: { id: 'goal', type: 'gol', data: { playerName: 'A. Valencia' } },
    lowerThird: { id: 'name', type: 'narradores', data: { name: 'Equipo de transmisión' } },
  } }} />);
  expect(screen.getByText('67:12')).toBeInTheDocument();
  expect(screen.getByText('2T')).toBeInTheDocument();
  expect(screen.getByText('A. Valencia')).toBeInTheDocument();
  expect(screen.getByText('Equipo de transmisión')).toBeInTheDocument();
  expect(container.querySelector('.tv-with-sponsor')).not.toBeNull();
});

test('la publicidad ocupa la franja inferior y conserva marcador y reloj', () => {
  const { container } = render(<OverlayComposition preview snapshot={{ ...previewSnapshot, sponsorDeck: { logos: { id: 'logo', startedAt: new Date().toISOString(), duration: 10, items: [{ name: 'Marca de prueba', kind: 'logo', secureUrl: '/logo.png', duration: 10 }] } }, graphics: { ...previewSnapshot.graphics, scoreboardVisible: true, clockVisible: true, lowerThird: { id: 'lower', type: 'narradores', data: { name: 'Narrador' } } } }} />);
  expect(container.querySelector('.tv-ad-active')).not.toBeNull();
  expect(container.querySelector('.tv-ad-logo')).toHaveTextContent('Marca de prueba');
  expect(container.querySelector('.tv-scorebug')).not.toBeNull();
  expect(container.querySelector('.tv-clock')).not.toBeNull();
});

test('el gol muestra el marcador vigente y resalta al equipo que anotó', () => {
  const { container } = render(<OverlayComposition snapshot={{ ...football, graphics: { ...football.graphics, temporary: { type: 'gol', data: { side: 'away', playerName: 'A. Valencia' } } } }} />);
  expect(container.querySelector('.tv-signal-score')).toHaveTextContent('2-1');
  expect(container.querySelector('.tv-signal-score')).toHaveAttribute('data-scored', 'away');
  expect(container.querySelector('.tv-scorebug > strong')).toHaveAttribute('data-scored', 'away');
});
test('las expulsiones y los penales aparecen solo cuando existen', () => {
  const { container, rerender } = render(<OverlayComposition snapshot={football} />);
  expect(container.querySelector('.tv-red-cards')).toBeNull();
  expect(container.querySelector('.tv-penalties')).toBeNull();
  const match = { ...football.match, discipline: { home: { redCards: 2 }, away: { redCards: 0 } }, score: { home: 1, away: 1, penaltiesHome: 4, penaltiesAway: 3 } };
  rerender(<OverlayComposition snapshot={{ ...football, match }} />);
  expect(screen.getByRole('img', { name: '2 expulsiones' })).toBeInTheDocument();
  expect(container.querySelector('.tv-penalties')).toHaveTextContent('Penales4-3');
  rerender(<OverlayComposition snapshot={{ ...football, match, graphics: { main: { type: 'resultado_final' } } }} />);
  expect(container).toHaveTextContent('Penales 4-3');
});
test('una alineación sin cargar lo dice en lugar de salir vacía y separa a los suplentes', () => {
  const { container, rerender } = render(<OverlayComposition snapshot={{ ...football, match: { ...football.match, lineups: { home: [], away: [] } }, graphics: { main: { type: 'alineacion_local' } } }} />);
  expect(container).toHaveTextContent('Alineación por confirmar');
  const home = [{ starter: true, captain: true, player: { _id: 'a', number: 1, sportsName: 'D. Herrera' } }, { starter: false, player: { _id: 'b', number: 12, sportsName: 'B. Lema' } }];
  rerender(<OverlayComposition snapshot={{ ...football, match: { ...football.match, lineups: { home, away: [] } }, graphics: { main: { type: 'alineacion_local' } } }} />);
  expect(container.querySelector('.tv-lineup-list')).toHaveTextContent('D. Herrera');
  expect(container.querySelector('.tv-lineup-list')).not.toHaveTextContent('B. Lema');
  expect(container.querySelector('.tv-lineup-bench')).toHaveTextContent('B. Lema');
});
test('solo los gráficos con duración preparan su salida animada', () => {
  const temporary = { id: 'g', type: 'gol', data: { side: 'home' } };
  const { container, unmount } = render(<OverlayComposition snapshot={{ ...football, graphics: { temporary: { ...temporary, expiresAt: new Date(Date.now() + 8000).toISOString() } } }} />);
  expect(container.querySelector('.tv-graphic')).toHaveClass('tv-exits');
  unmount();
  const fixed = render(<OverlayComposition snapshot={{ ...football, graphics: { temporary } }} />);
  expect(fixed.container.querySelector('.tv-graphic')).not.toHaveClass('tv-exits');
});
const marks = element => [...element.querySelectorAll('i')].map(item => item.dataset.kick);
const penalties = (kicksHome, kicksAway, extra) => ({ ...football.match, clock: { ...football.match.clock, period: 'Penales' }, score: { home: 1, away: 1, kicksHome, kicksAway, penaltiesHome: kicksHome.split('1').length - 1, penaltiesAway: kicksAway.split('1').length - 1, ...extra } });
test('la tanda muestra cuántos penales van cobrados, cuáles entraron y cuáles se fallaron', () => {
  const { container, rerender } = render(<OverlayComposition snapshot={{ ...football, match: penalties('', '') }} />);
  expect(screen.getByRole('img', { name: 'Penales. Deportivo del Norte: 0 de 0. Atlético del Valle: 0 de 0' })).toBeInTheDocument();
  rerender(<OverlayComposition snapshot={{ ...football, match: penalties('1101', '100') }} />);
  expect(screen.getByRole('img', { name: 'Penales. Deportivo del Norte: 3 de 4. Atlético del Valle: 1 de 3' })).toBeInTheDocument();
  const [home, away] = container.querySelectorAll('.tv-shootout .tv-kicks');
  expect(marks(home)).toEqual(['scored', 'scored', 'missed', 'scored', 'pending']);
  expect(marks(away)).toEqual(['scored', 'missed', 'missed', 'pending', 'pending']);
  // El total ya está en la tanda: el marcador no lo repite.
  expect(container.querySelector('.tv-penalties')).toBeNull();
});
test('la tanda no invade una placa ni aparece sin marcador, y el resultado conserva los cobros', () => {
  const match = penalties('11011', '1010');
  const { container, rerender } = render(<OverlayComposition snapshot={{ ...football, match, graphics: { ...football.graphics, main: { type: 'alineacion_local' } } }} />);
  expect(container.querySelector('.tv-shootout')).toBeNull();
  expect(container.querySelector('.tv-penalties')).toHaveTextContent('Penales4-2');
  rerender(<OverlayComposition snapshot={{ ...football, match, graphics: {} }} />);
  expect(container.querySelector('.tv-shootout')).toBeNull();
  rerender(<OverlayComposition snapshot={{ ...football, match, graphics: { main: { type: 'resultado_final' } } }} />);
  expect(container).toHaveTextContent('Penales 4-2');
  expect([...container.querySelectorAll('.tv-match-showcase-score .tv-kicks')].map(marks)).toEqual([['scored', 'scored', 'missed', 'scored', 'scored'], ['scored', 'missed', 'scored', 'missed', 'pending']]);
});
test('un penal fallado muestra el total solo si pertenece a la tanda', () => {
  const temporary = { type: 'penalty_missed', data: { side: 'away', playerName: 'R. Molina' } };
  const { container, rerender } = render(<OverlayComposition snapshot={{ ...football, match: penalties('11', '10'), graphics: { temporary } }} />);
  expect(container).toHaveTextContent('PENAL FALLADO');
  expect(container.querySelector('.tv-signal-score')).toHaveTextContent('2-1');
  expect(container.querySelector('.tv-signal-score')).not.toHaveAttribute('data-scored');
  rerender(<OverlayComposition snapshot={{ ...football, graphics: { temporary } }} />);
  expect(container).toHaveTextContent('PENAL FALLADO');
  expect(container.querySelector('.tv-signal-score')).toBeNull();
});

const brand = { id: 'a', name: 'Ferretería', kind: 'logo', secureUrl: '/logo.png', category: 'Auspiciante oficial', headline: 'Todo para tu obra', description: 'Entrega el mismo día', location: 'Av. Atahualpa 10-20', phone: '06 295 0000', url: 'https://www.ferreteria.ec/' };
const rotating = (item, ago = 0) => ({ ...football, sponsorDeck: { logos: { id: 'logos', startedAt: new Date(Date.now() - ago * 1000).toISOString(), duration: item.duration, items: [item] } } });
test('la franja del auspiciante muestra su información completa y a la mitad cambia al mensaje', () => {
  const { container, rerender } = render(<OverlayComposition snapshot={rotating({ ...brand, duration: 10 })} />);
  const strip = () => container.querySelector('.tv-ad-logo');
  for (const text of ['Auspiciante oficial', 'Ferretería', 'Todo para tu obra', 'Av. Atahualpa 10-20', '06 295 0000', 'ferreteria.ec']) expect(strip()).toHaveTextContent(text);
  expect(strip()).not.toHaveTextContent('https://');
  expect(strip()).not.toHaveTextContent('Entrega el mismo día');
  rerender(<OverlayComposition snapshot={rotating({ ...brand, duration: 10 }, 6)} />);
  for (const text of ['Ferretería', 'Entrega el mismo día', '06 295 0000']) expect(strip()).toHaveTextContent(text);
  expect(strip()).not.toHaveTextContent('Todo para tu obra');
  // Con pocos segundos no alcanza a leerse un segundo texto.
  rerender(<OverlayComposition snapshot={rotating({ ...brand, duration: 5 }, 4)} />);
  expect(strip()).toHaveTextContent('Todo para tu obra');
});
test('una marca sin datos muestra su logo y su nombre, y una secuencia antigua sigue funcionando', () => {
  const { container } = render(<OverlayComposition snapshot={rotating({ name: 'Marca', kind: 'logo', secureUrl: '/logo.png', duration: 10 })} />);
  expect(container.querySelector('.tv-ad-mark img')).toHaveAttribute('src', '/logo.png');
  expect(container.querySelector('.tv-ad-logo')).toHaveTextContent('Marca');
  expect(container.querySelector('.tv-ad-contact')).toBeNull();
});
test('un evento general usa la misma franja, con las iniciales si la marca no tiene logo', () => {
  const { container } = render(<OverlayComposition snapshot={{ mode: 'general', tournament: {}, sponsors: [{ ...brand, headline: '', durationSeconds: 10 }], graphics: { sponsorBugVisible: true } }} />);
  expect(container.querySelector('.tv-ad-mark')).toHaveTextContent('FE');
  expect(container.querySelector('.tv-ad-logo')).toHaveTextContent('Entrega el mismo día');
});
test('la animación de una marca se reproduce en silencio y a pantalla completa cuando es para eso', () => {
  jest.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const ads = full => ({ ...football, sponsorDeck: { ads: { id: 'ads', startedAt: new Date().toISOString(), duration: 6, items: [{ id: `m-${full}`, name: 'Marca', kind: 'motion', secureUrl: '/motion.webm', duration: 6, muted: true, full }] } } });
  const { container, rerender, unmount } = render(<OverlayComposition snapshot={ads(true)} />);
  expect(container.querySelector('.tv-media-layer video').muted).toBe(true);
  expect(container.querySelector('.tv-media-layer')).toHaveStyle({ left: '0px', top: '0px', width: '1920px', height: '1080px' });
  rerender(<OverlayComposition snapshot={ads(false)} />);
  expect(container.querySelector('.tv-media-layer')).toHaveStyle({ left: '96px', top: '864px', width: '1728px', height: '152px' });
  unmount();
  jest.restoreAllMocks();
});
