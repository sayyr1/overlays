import { teamCrest } from './TeamBadge';
import React, { useEffect, useState } from "react";
import "./broadcast.css";
import MediaComposition from "./MediaComposition";
import SponsorStrip from "./SponsorStrip";
import ScreenMusic from "./ScreenMusic";
import Kicks from "./Kicks";
import { shootoutOf } from '../../utils/shootout';
import { sponsorPlayback } from '../../utils/sponsorPlayback';
import { teamColor, textOn, visibleOn } from '../../utils/teamColor';
import './sponsor-deck.css';
import './football-package.css';

const seconds = (clock, now) =>
  (clock?.elapsedSeconds || 0) +
  (clock?.running && clock?.startedAt
    ? Math.max(
        0,
        Math.floor((now - new Date(clock.startedAt).getTime()) / 1000),
      )
    : 0);
const clockText = (clock, now) => {
  const value = seconds(clock, now);
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
};
export const statShare = (home, away) => {
  const value = input => Number.isFinite(Number(input)) ? Math.max(0, Number(input)) : 0;
  const a = value(home), b = value(away);
  return a + b ? Math.round(a / (a + b) * 100) : 50;
};

const homeColor = match => teamColor(match.homeTeam, '#4478AE');
const awayColor = match => teamColor(match.awayTeam, '#C75461');
const plateColors = color => ({ '--team-color': color, '--team-ink': textOn(color, '#ffffff') });
const penalties = match => {
  const home = Number(match.score?.penaltiesHome) || 0, away = Number(match.score?.penaltiesAway) || 0;
  return match.clock?.period === 'Penales' || home + away > 0 ? [home, away] : null;
};
const RedCards = ({ match, side }) => {
  const total = Math.min(5, Number(match.discipline?.[side]?.redCards) || 0);
  return total ? <span className="tv-red-cards" role="img" aria-label={`${total} ${total === 1 ? 'expulsión' : 'expulsiones'}`}>{Array.from({ length: total }, (_, index) => <i key={index} />)}</span> : null;
};
function Shootout({ match, shootout }) {
  const sides = [['home', match.homeTeam, 'LOC'], ['away', match.awayTeam, 'VIS']];
  return (
    <div className="tv-shootout" role="img" aria-label={`Penales. ${sides.map(([side, team, fallback]) => `${team?.name || fallback}: ${shootout[side].scored} de ${shootout[side].taken}`).join('. ')}`}>
      {sides.map(([side, team, fallback]) => (
        <React.Fragment key={side}>
          <span className="tv-shootout-team" data-side={side}>{team && <img src={teamCrest(team)} alt="" />}<b>{team?.code || team?.shortName || fallback}</b></span>
          <strong><span key={shootout[side].scored}>{shootout[side].scored}</span></strong>
          <Kicks className="tv-kicks" team={shootout[side]} />
        </React.Fragment>
      ))}
    </div>
  );
}

export default function OverlayComposition({ snapshot, preview = false }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const match = snapshot?.match;
  const general = snapshot?.mode && snapshot.mode !== 'sports';
  const live = graphic => graphic?.expiresAt && new Date(graphic.expiresAt).getTime() <= now ? null : graphic;
  const graphics = { ...snapshot?.graphics, main: live(snapshot?.graphics?.main), temporary: live(snapshot?.graphics?.temporary), lowerThird: live(snapshot?.graphics?.lowerThird) };
  const colors = snapshot?.tournament?.colors || {};
  // The tracker sits where a full plate starts, so the score strip keeps the total while one is on air.
  const shootout = !general && graphics.scoreboardVisible && !graphics.main ? shootoutOf(match) : null;
  const advertising = sponsorPlayback(snapshot?.sponsorDeck, now);
  const adOutput = advertising.active && (advertising.item.kind === 'logo' ? <SponsorStrip brand={advertising.item} elapsed={(now - new Date(advertising.layer.activatedAt).getTime()) / 1000} duration={advertising.item.duration} /> : <MediaComposition layers={{ ad: advertising.layer }} now={now} preview={preview} />);
  if (!match && !general)
    return (
      <div className={`tv-overlay-root ${preview ? "tv-overlay-preview" : ""}`}>
        {preview && !advertising.active && !Object.values(snapshot?.mediaLayers || {}).some(layer => layer.visible) && <div className="tv-overlay-empty">Esperando partido activo</div>}
        <MediaComposition layers={snapshot?.mediaLayers} now={now} preview={preview} />
        {adOutput}
      </div>
    );
  return (
    <div
      className={`tv-overlay-root ${general ? '' : 'tv-sports'} ${preview ? "tv-overlay-preview" : ""} ${advertising.active ? 'tv-ad-active' : ''} ${graphics.sponsorBugVisible && snapshot?.sponsors?.length ? "tv-with-sponsor" : ""}`}
      style={{
        "--primary": colors.primary,
        "--secondary": colors.secondary,
        "--accent": colors.accent,
        "--text": colors.text,
        "--background": colors.background,
        "--on-accent": textOn(colors.accent),
        "--on-primary": textOn(colors.primary, '#ffffff'),
        ...(match ? { '--home': homeColor(match), '--away': awayColor(match), '--home-bar': visibleOn(homeColor(match), colors.background), '--away-bar': visibleOn(awayColor(match), colors.background) } : {}),
      }}
    >
      <MediaComposition layers={snapshot?.mediaLayers} now={now} preview={preview} />
      {adOutput}
      {!general && !preview && <ScreenMusic graphic={graphics.main} enabled={Boolean(graphics.screenMusic)} paused={advertising.active && advertising.item.kind === 'video'} />}
      {!general && graphics.scoreboardVisible && (
        <div className="tv-scorebug">
          {snapshot.tournament?.logo?.secureUrl && (
            <img
              className="tv-scorebug-brand"
              src={snapshot.tournament.logo.secureUrl}
              alt=""
            />
          )}
          <div className="tv-team-side" style={{ '--team-color': homeColor(match) }}>
            {match.homeTeam && (
              <img src={teamCrest(match.homeTeam)} alt="" />
            )}
            <b>{match.homeTeam?.code || match.homeTeam?.shortName || "LOC"}</b>
            <RedCards match={match} side="home" />
          </div>
          <strong data-scored={graphics.temporary?.type === 'gol' ? graphicSide(graphics.temporary, match) : undefined}>
            <span>{match.score.home}</span><i>-</i><span>{match.score.away}</span>
          </strong>
          <div className="tv-team-side tv-right" style={{ '--team-color': awayColor(match) }}>
            <RedCards match={match} side="away" />
            <b>{match.awayTeam?.code || match.awayTeam?.shortName || "VIS"}</b>
            {match.awayTeam && (
              <img src={teamCrest(match.awayTeam)} alt="" />
            )}
          </div>
          {graphics.clockVisible && (
            <span className="tv-clock">
              <b>{clockText(match.clock, now)}</b>
              <small>{({ "Primer tiempo": "1T", "Segundo tiempo": "2T", "Descanso": "MT", "Penales": "PEN" })[match.clock.period] || match.clock.period}</small>
              {match.clock.addedTime > 0 && <em>+{match.clock.addedTime}</em>}
            </span>
          )}
          {penalties(match) && !shootout && <span className="tv-penalties"><small>Penales</small><b>{penalties(match).join('-')}</b></span>}
        </div>
      )}
      {shootout && <Shootout match={match} shootout={shootout} />}
      {!general && graphics.clockVisible && !graphics.scoreboardVisible && (
        <div className="tv-standalone-clock">
          {clockText(match.clock, now)} · {match.clock.period}
        </div>
      )}
      {graphics.channelBugVisible && (
        <div className="tv-channel-bug">
          IMBABURA
          <br />
          <b>EN VIVO</b>
        </div>
      )}
      {graphics.sponsorBugVisible && !advertising.active && (
        <SponsorRibbon sponsors={snapshot?.sponsors || []} now={now} />
      )}
      {general && ['main', 'temporary', 'lowerThird'].map(layer => graphics[layer] && <BroadcastGraphic key={graphics[layer].id} graphic={graphics[layer]} now={now} tournament={snapshot.tournament} />)}
      {!general && graphics.main && (
        <RenderGraphic
          key={graphics.main.id}
          graphic={graphics.main}
          match={match}
          tournament={snapshot.tournament}
          kind="main"
        />
      )}
      {!general && graphics.temporary && (
        <Graphic
          key={graphics.temporary.id}
          graphic={graphics.temporary}
          match={match}
          tournament={snapshot.tournament}
          kind="temporary"
        />
      )}
      {!general && graphics.lowerThird && (
        <Graphic
          key={graphics.lowerThird.id}
          graphic={graphics.lowerThird}
          match={match}
          tournament={snapshot.tournament}
          kind="lower"
        />
      )}
    </div>
  );
}

function EventMark({ tournament }) {
  return tournament?.logo?.secureUrl ? <img className="tv-event-mark" src={tournament.logo.secureUrl} alt={`Logo de ${tournament.name}`} /> : null;
}
function MatchIdentity({ match, score = false }) {
  return <h1 className="tv-match-identity"><span>{match.homeTeam && <img src={teamCrest(match.homeTeam)} alt={`Escudo de ${match.homeTeam.name}`} />}{match.homeTeam?.shortName || match.homeTeam?.name || 'Local'}</span><em>{score ? `${match.score.home} - ${match.score.away}` : 'vs'}</em><span>{match.awayTeam?.shortName || match.awayTeam?.name || 'Visitante'}{match.awayTeam && <img src={teamCrest(match.awayTeam)} alt={`Escudo de ${match.awayTeam.name}`} />}</span></h1>;
}
export function graphicTeam(graphic, match) {
  const data = graphic.data || {};
  const teams = [match.homeTeam, match.awayTeam].filter(Boolean);
  if (data.team || data.teamId) return teams.find(team => String(team.id || team._id) === String(data.team || data.teamId)) || null;
  if (data.side === 'home') return match.homeTeam;
  if (data.side === 'away') return match.awayTeam;
  if (data.teamName) {
    const candidates = teams.filter(team => [team.name, team.shortName].includes(data.teamName));
    if (candidates.length === 1) return candidates[0];
  }
  return null;
}
const graphicSide = (graphic, match) => {
  const team = graphicTeam(graphic, match);
  return !team ? undefined : team === match.homeTeam ? 'home' : 'away';
};
// Seconds left when the graphic appears, so it can leave with a movement instead of a cut.
const exitDelay = graphic => {
  const left = graphic.expiresAt ? new Date(graphic.expiresAt).getTime() - Date.now() : 0;
  return left > 900 ? { '--exit-at': `${left - 320}ms` } : null;
};
function BroadcastGraphic({ graphic, now, tournament }) {
  const type = graphic.type.replace('broadcast_', '');
  const full = ['opening', 'break', 'ending', 'countdown'].includes(type);
  const labels = { opening: 'BIENVENIDOS', break: 'PAUSA', ending: 'HASTA PRONTO', countdown: 'COMENZAMOS EN', speaker: 'EN CONVERSACIÓN', topic: 'AHORA', location: 'DESDE', social: 'CONECTA', announcement: 'INFORMACIÓN' };
  const remaining = Math.max(0, Math.ceil(((new Date(graphic.activatedAt).getTime() || now) + (graphic.data?.seconds || 300) * 1000 - now) / 1000));
  return <section className={`tv-broadcast-card ${full ? 'tv-broadcast-full' : type === 'announcement' ? 'tv-broadcast-notice' : 'tv-broadcast-lower'}`}>
    {(full || tournament?.logo?.secureUrl) && <div className="tv-broadcast-brand">{tournament?.logo?.secureUrl && <img src={tournament.logo.secureUrl} alt={`Logo de ${tournament.name}`} />}<span>{tournament?.name}</span></div>}
    <span className="tv-graphic-kicker">{labels[type] || 'EN VIVO'}</span>
    <h1>{graphic.data?.title}</h1>
    {graphic.data?.subtitle && <p>{graphic.data.subtitle}</p>}
    {type === 'countdown' && <strong className="tv-broadcast-countdown">{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</strong>}
  </section>;
}

function SponsorRibbon({ sponsors, now }) {
  const active = sponsors.filter((sponsor) => sponsor.active !== false);
  if (!active.length) return null;
  const total = active.reduce(
    (sum, sponsor) => sum + Math.max(3, Number(sponsor.durationSeconds) || 10),
    0,
  );
  let cursor = Math.floor(now / 1000) % total;
  let sponsor = active[0];
  for (const item of active) {
    const duration = Math.max(3, Number(item.durationSeconds) || 10);
    if (cursor < duration) {
      sponsor = item;
      break;
    }
    cursor -= duration;
  }
  return <SponsorStrip brand={{ ...sponsor, secureUrl: sponsor.logo?.secureUrl }} elapsed={cursor} duration={Math.max(3, Number(sponsor.durationSeconds) || 10)} />;
}

function RenderGraphic(props) {
  const { graphic, match } = props;
  if (["descanso", "resultado_final", "tabla_vivo"].includes(graphic.type))
    return <MatchScoreCard match={match} tournament={props.tournament} type={graphic.type} />;
  if (graphic.type === "estadisticas") {
    const rows = [
      ["Posesión", "possession", "%"],
      ["Remates", "shots", ""],
      ["Al arco", "onTarget", ""],
      ["Corners", "corners", ""],
      ["Faltas", "fouls", ""],
    ];
    return (
      <section className={`tv-graphic tv-graphic-full ${props.tournament?.logo?.secureUrl ? 'tv-event-branded' : ''}`}>
        <EventMark tournament={props.tournament} />
        <span className="tv-graphic-kicker">ESTADÍSTICAS DEL PARTIDO</span>
        <MatchIdentity match={match} />
        <div className="tv-stat-board">
          {rows.map(([name, field, suffix]) => (
            <p key={field} style={{ '--home-share': `${statShare(match.stats?.home?.[field], match.stats?.away?.[field])}%` }}>
              <b>
                {match.stats?.home?.[field] ?? 0}
                {suffix}
              </b>
              <span>{name}</span>
              <b>
                {match.stats?.away?.[field] ?? 0}
                {suffix}
              </b>
            </p>
          ))}
        </div>
      </section>
    );
  }
  if (graphic.type === "arbitros")
    return (
      <section className={`tv-graphic tv-graphic-full tv-officials ${props.tournament?.logo?.secureUrl ? 'tv-event-branded' : ''}`}>
        <EventMark tournament={props.tournament} />
        <span className="tv-graphic-kicker">CUERPO ARBITRAL</span>
        <h1><small>Árbitro central</small>{match.officials?.referee || "Por confirmar"}</h1>
        {(match.officials?.assistants || []).filter(Boolean).length > 0 && <div className="tv-officials-list">
          {match.officials.assistants.map((name, index) => name && <p key={`${index}-${name}`}><small>{index < 2 ? `Asistente ${index + 1}` : 'Cuarto árbitro'}</small>{name}</p>)}
        </div>}
      </section>
    );
  if (["presentacion", "enfrentamiento"].includes(graphic.type))
    return (
      <section className={`tv-opening-card ${props.tournament?.logo?.secureUrl ? 'tv-event-branded' : ''}`}>
        <EventMark tournament={props.tournament} />
        <span className="tv-opening-kicker">{match.round || "EL PARTIDO"}</span>
        <p>{props.tournament?.name || "FUTBOL EN VIVO"}</p>
        <div className="tv-opening-matchup">
          <div style={{ '--team-color': homeColor(match) }}>
            {match.homeTeam ? (
              <span className="tv-match-showcase-crest"><img src={teamCrest(match.homeTeam)} alt="" /></span>
            ) : null}
            <b>
              {match.homeTeam?.shortName || match.homeTeam?.name || "Local"}
            </b>
          </div>
          <strong>VS</strong>
          <div style={{ '--team-color': awayColor(match) }}>
            {match.awayTeam ? (
              <span className="tv-match-showcase-crest"><img src={teamCrest(match.awayTeam)} alt="" /></span>
            ) : null}
            <b>
              {match.awayTeam?.shortName || match.awayTeam?.name || "Visitante"}
            </b>
          </div>
        </div>
        {match.stadium && <footer>{match.stadium}</footer>}
      </section>
    );
  return <Graphic {...props} />;
}

const scoreStages = {
  descanso: ['MEDIO TIEMPO', 'Final del primer tiempo'],
  resultado_final: ['RESULTADO FINAL', 'Final del partido'],
  tabla_vivo: ['RESULTADO EN VIVO', ''],
};
// A level match has no winner unless penalties decided it.
export const winnerOf = match => {
  const { home = 0, away = 0, penaltiesHome = 0, penaltiesAway = 0 } = match.score || {};
  const lead = home - away || penaltiesHome - penaltiesAway;
  return lead > 0 ? 'home' : lead < 0 ? 'away' : undefined;
};
function MatchScoreCard({ match, tournament, type }) {
  const [stage, detail] = scoreStages[type];
  const shootout = type === 'descanso' ? null : penalties(match);
  const kicks = shootout && shootoutOf(match);
  const teamName = (team, fallback) => team?.shortName || team?.name || fallback;
  const winner = type === 'resultado_final' ? winnerOf(match) : undefined;
  const plate = (team, fallback, color, side) => (
    <div className="tv-match-showcase-team" data-winner={winner === side || undefined} style={{ '--team-color': color }}>
      <div className="tv-match-showcase-crest">
        {team ? (
          <img src={teamCrest(team)} alt="" />
        ) : (
          <span>{team?.code || fallback}</span>
        )}
      </div>
      <b>{teamName(team, fallback)}</b>
    </div>
  );
  return (
    <section className={`tv-match-showcase-card tv-is-${type}`}>
      <header className="tv-match-showcase-header">
        <span>{tournament?.name || "FÚTBOL EN VIVO"}</span>
        {tournament?.logo?.secureUrl && (
          <img src={tournament.logo.secureUrl} alt="" />
        )}
        <strong>{stage}</strong>
      </header>
      <div className="tv-match-showcase-body">
        {plate(match.homeTeam, 'LOC', homeColor(match), 'home')}
        <div className="tv-match-showcase-score">
          <strong>{match.score.home}</strong>
          <div className="tv-match-showcase-divider"><i>-</i></div>
          <strong>{match.score.away}</strong>
          <span className={kicks ? 'tv-with-kicks' : undefined}>
            <b>{shootout ? `Penales ${shootout.join('-')}` : detail || match.clock?.period}</b>
            {kicks && <><Kicks className="tv-kicks" team={kicks.home} /><Kicks className="tv-kicks" team={kicks.away} /></>}
          </span>
        </div>
        {plate(match.awayTeam, 'VIS', awayColor(match), 'away')}
      </div>
      <footer className="tv-match-showcase-footer">
        <span>{match.round || "Partido oficial"}</span>
        <b>{match.stadium || "Transmisión en vivo"}</b>
      </footer>
    </section>
  );
}

function Graphic({ graphic, match, tournament, kind }) {
  const [exit] = useState(() => exitDelay(graphic));
  const label =
    {
      presentacion: "PRESENTACIÓN DEL PARTIDO",
      enfrentamiento: "ENFRENTAMIENTO",
      alineacion_local: "ALINEACIÓN LOCAL",
      alineacion_visitante: "ALINEACIÓN VISITANTE",
      formacion_local: "FORMACIÓN LOCAL",
      formacion_visitante: "FORMACIÓN VISITANTE",
      descanso: "MEDIO TIEMPO",
      resultado_final: "RESULTADO FINAL",
      gol: "GOL",
      yellow_card: "TARJETA AMARILLA",
      red_card: "TARJETA ROJA",
      substitution: "SUSTITUCIÓN",
      penal: "PENAL CONVERTIDO",
      penalty_missed: "PENAL FALLADO",
      var: "REVISIÓN VAR",
      injury: "ATENCIÓN MÉDICA",
      jugador_destacado: "JUGADOR DESTACADO",
      patrocinador: "PRESENTADO POR",
      aviso: "AVISO INFORMATIVO",
      rotulo_jugador: "JUGADOR",
      rotulo_entrenador: "ENTRENADOR",
      narradores: "NARRACIÓN",
      comentaristas: "COMENTARIOS",
    }[graphic.type] || "IMBABURA EN VIVO";
  const full = kind === "main";
  const lineup =
    graphic.type.includes("alineacion") || graphic.type.includes("formacion");
  const isHome = graphic.type.endsWith("local");
  const lineupItems = isHome ? match.lineups?.home : match.lineups?.away;
  const team = lineup ? (isHome ? match.homeTeam : match.awayTeam) : graphicTeam(graphic, match);
  const title = graphic.data?.playerName || graphic.data?.name || graphic.data?.message || graphic.data?.teamName || team?.shortName || team?.name;
  const teamName = team?.shortName || team?.name || graphic.data?.teamName;
  const side = !full && graphicSide(graphic, match);
  // A penalty missed during the match has no shootout total to show.
  const signal = full ? null : { gol: 'score', penal: 'penalties', penalty_missed: penalties(match) && 'penalties', yellow_card: 'card', red_card: 'card', var: 'var' }[graphic.type];
  const starters = (lineupItems || []).filter(item => item.starter);
  const bench = (lineupItems || []).filter(item => !item.starter && item.player);
  const playerName = item => item.player?.sportsName || item.player?.fullName;
  return (
    <section
      className={`tv-graphic ${full ? "tv-graphic-full" : ""} ${kind === "lower" ? "tv-graphic-lower" : ""} ${lineup ? "tv-lineup" : ""} ${tournament?.logo?.secureUrl ? 'tv-event-branded' : ''} ${team && !full ? 'tv-team-event' : ''} ${signal ? 'tv-with-signal' : ''} ${exit ? 'tv-exits' : ''}`}
      data-event={graphic.type}
      style={{ ...exit, ...(team ? plateColors(team === match.homeTeam ? homeColor(match) : awayColor(match)) : {}) }}
    >
      {!signal && <EventMark tournament={tournament} />}
      {team && !full && <img className="tv-team-event-crest" src={teamCrest(team)} alt={`Escudo de ${team.name}`} />}
      {signal === 'card' && <i className="tv-signal-card" aria-hidden="true" />}
      {signal === 'var' && <b className="tv-signal-var" aria-hidden="true">VAR</b>}
      {signal === 'score' && <span className="tv-signal-score" data-scored={side || undefined}><b>{match.score.home}</b><i>-</i><b>{match.score.away}</b></span>}
      {signal === 'penalties' && <span className="tv-signal-score" data-scored={(graphic.type === 'penal' && side) || undefined}><b>{match.score.penaltiesHome || 0}</b><i>-</i><b>{match.score.penaltiesAway || 0}</b></span>}
      <span className="tv-graphic-kicker">{full || title ? label : tournament?.name || 'EN VIVO'}</span>
      {full && !lineup && (
        <>
          <h1>
            {match.homeTeam?.name}{" "}
            <em>
              {graphic.type === "resultado_final"
                ? `${match.score.home} — ${match.score.away}`
                : "vs"}
            </em>{" "}
            {match.awayTeam?.name}
          </h1>
          <p>
            {graphic.type === "resultado_final"
              ? "Marcador final"
              : `${match.stadium || "Imbabura"} · ${match.round || "Partido oficial"}`}
          </p>
        </>
      )}
      {lineup && (
        <>
          <h1 className="tv-lineup-identity">{team && <img src={teamCrest(team)} alt={`Escudo de ${team.name}`} />}{team?.name}</h1>
          {starters.length ? <div className="tv-lineup-list">
            {starters.map((item, index) => (
              <span key={item.player?._id || index}>
                <b>{item.player?.number ?? "—"}</b>
                <span>{playerName(item)}{item.captain && <i title="Capitán">C</i>}</span>
              </span>
            ))}
          </div> : <p className="tv-lineup-empty">Alineación por confirmar</p>}
          {bench.length > 0 && <p className="tv-lineup-bench"><b>Suplentes</b> {bench.map(playerName).join(', ')}</p>}
          <footer className="tv-lineup-footer"><span>Once inicial</span><span>{match.round || 'Partido oficial'}</span></footer>
        </>
      )}
      {!full && <h1>{title || `${label[0]}${label.slice(1).toLowerCase().replace(/\bvar\b/, 'VAR')}`}</h1>}
      {!full && teamName && teamName !== title && <p className="tv-graphic-detail">{teamName}</p>}
    </section>
  );
}
