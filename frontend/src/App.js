import { TeamLibrary, EventTeams } from './components/overlay/TeamWorkspace';
import EventCreator from './components/workspace/EventCreator';
import MatchSheet from './components/workspace/MatchSheet';
import DeleteMatch from './components/workspace/DeleteMatch';
import { eventThemes } from './utils/eventThemes';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Pusher from "pusher-js";
import "./App.css";
import MediaStudio from "./components/overlay/MediaStudio";
import { SponsorLibrary, EventSponsors } from "./components/overlay/SponsorWorkspace";
import ObsAudioPanel from './components/overlay/ObsAudioPanel';
import ReplayPanel from './components/overlay/ReplayPanel';
import OutputSettings from './components/overlay/OutputSettings';
import ReplayBranding from './components/overlay/ReplayBranding';
import { uploadEventLogo } from './components/overlay/EventLogoField';
import { clockSeconds as seconds, clockText } from './utils/matchClock';
import { freeMediaSlot } from './utils/previewSnapshot';
import { inShootout, shootoutOf } from './utils/shootout';
import Kicks from './components/overlay/Kicks';
import pollWhileVisible from './utils/pollWhileVisible';
import OverlayComposition from "./components/overlay/OverlayComposition";
import ResponsivePreview from './components/overlay/ResponsivePreview';
import ProductionConsole from './components/console/ProductionConsole';
import PlayerSheet from './components/console/PlayerSheet';
import { matchName } from './components/console/MatchPicker';
import { BroadcastControls, BroadcastEditor } from "./components/overlay/BroadcastStudio";
import WorkspaceShell from './components/workspace/WorkspaceShell';
import './components/console/tokens.css';
import './components/workspace/workspace.css';

const API = String(
  process.env.REACT_APP_API_URL ||
    (process.env.NODE_ENV === "production" ? "" : "http://localhost:5000"),
).replace(/\/$/, "");
const api = async (path, options = {}) => {
  const response = await fetch(`${API}/api/sports${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const deletingEvent = options.method === 'DELETE' && path.startsWith('/tournaments/');
    const fallback = deletingEvent && [404, 405].includes(response.status)
      ? 'El servidor no reconoce la ruta para eliminar eventos. Comprueba que el backend actualizado esté publicado y que esta aplicación apunte a él.'
      : [502, 503, 504].includes(response.status)
        ? 'El servidor no está disponible o tardó demasiado en responder. Intenta nuevamente.'
        : 'El servidor devolvió una respuesta sin detalles del error.';
    throw new Error(`${data.message || fallback} (HTTP ${response.status})`);
  }
  return data;
};
const remoteApi = async (slug, token, suffix = "", options = {}) => {
  const joiner = suffix.includes("?") ? "&" : "?";
  const response = await fetch(
    `${API}/api/sports/remote/tournaments/${encodeURIComponent(slug)}${suffix}${joiner}token=${encodeURIComponent(token)}`,
    {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data.message || "No se pudo completar la acción remota.");
  return data;
};
const isInput = (element) =>
  ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
function Overlay() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get("token") || "";
  const permanent = window.location.pathname.replace(/\/+$/, '') === '/overlay/programa';
  const outputRevision = useRef(-1);
  const observed = useRef(null);
  const request = useRef(0);
  const fetching = useRef(false);
  const again = useRef(false);
  const fetchedAt = useRef(0);
  // True only while Pusher is subscribed and has not missed a change.
  const live = useRef(false);
  const slug = window.location.pathname.split("/").filter(Boolean).pop();
  const refresh = useCallback(async (scheduled = false) => {
    if (fetching.current) {
      // A notice that arrives mid-request may describe something newer than its answer.
      if (scheduled !== true) again.current = true;
      return;
    }
    fetching.current = true;
    fetchedAt.current = Date.now();
    const version = ++request.current;
    try {
      const data = await api(
        permanent ? `/overlay/output?token=${encodeURIComponent(token)}` : `/overlay/tournaments/${encodeURIComponent(slug)}?token=${encodeURIComponent(token)}`,
      );
      if (version !== request.current) return;
      const next = permanent ? data.snapshot : data;
      if (permanent) outputRevision.current = data.outputRevision;
      // The poll found a change Pusher never announced (quota, outage): stop trusting it.
      if (scheduled === true && observed.current && next?.tournamentId === observed.current.tournamentId && next.revision > observed.current.revision) live.current = false;
      setSnapshot(previous => {
        const value = !previous || !next || previous.tournamentId !== next.tournamentId || next.revision >= previous.revision ? next : previous;
        observed.current = value; return value;
      });
      setError("");
    } catch (e) {
      if (version !== request.current) return;
      setError(e.message);
      if (permanent && e.message.includes('HTTP 403')) { observed.current = null; setSnapshot(null); }
    } finally {
      fetching.current = false;
      if (again.current) { again.current = false; refresh(); }
    }
  }, [slug, token, permanent]);
  // Pusher entrega el cambio inmediato y el sondeo baja a 10 s. Sin Pusher, o si se
  // pierde una notificación, vuelve a ser cada 2 s.
  useEffect(() => {
    refresh();
    const id = setInterval(() => { if (!live.current || Date.now() - fetchedAt.current >= 9900) refresh(true); }, 2000);
    return () => clearInterval(id);
  }, [refresh]);
  const heartbeat = useCallback(() => {
    if (!slug || !token) return;
    api(
      permanent ? `/overlay/output/heartbeat?token=${encodeURIComponent(token)}` : `/overlay/tournaments/${encodeURIComponent(slug)}/heartbeat?token=${encodeURIComponent(token)}`,
      { method: "POST", ...(permanent ? { body: JSON.stringify({ outputRevision: outputRevision.current, tournamentId: observed.current?.tournamentId, stateRevision: observed.current?.revision }) } : {}) },
    ).catch(() => undefined);
  }, [slug, token, permanent]);
  useEffect(() => {
    heartbeat();
    const id = window.setInterval(heartbeat, permanent ? 6000 : 12000);
    return () => window.clearInterval(id);
  }, [heartbeat, permanent]);
  // Confirms each change as soon as it is drawn instead of on the next heartbeat.
  useEffect(() => {
    if (permanent && snapshot?.tournamentId) heartbeat();
  }, [heartbeat, permanent, snapshot?.tournamentId, snapshot?.revision]);
  useEffect(() => {
    const key = process.env.REACT_APP_PUSHER_KEY || window.__VITE_PUSHER_KEY__;
    const cluster =
      process.env.REACT_APP_PUSHER_CLUSTER || window.__VITE_PUSHER_CLUSTER__;
    if (!key || !cluster || !snapshot?.tournamentId) return undefined;
    const pusher = new Pusher(key, {
      cluster,
      channelAuthorization: {
        endpoint: permanent ? `${API}/api/sports/overlay/output/auth?token=${encodeURIComponent(token)}` : `${API}/api/sports/overlay/auth?slug=${encodeURIComponent(slug)}&token=${encodeURIComponent(token)}`,
        transport: "ajax",
      },
    });
    const channel = pusher.subscribe(
      `private-overlay-${snapshot.tournamentId}`,
    );
    channel.bind("overlay-invalidated", () => { live.current = true; refresh(); });
    channel.bind("overlay-state", next => { live.current = true; setSnapshot(old => {
      const value = old?.tournamentId === next.tournamentId && next.revision > old.revision ? next : old;
      observed.current = value; return value;
    }); });
    // Also covers whatever changed between the first load and the subscription.
    channel.bind("pusher:subscription_succeeded", () => { live.current = true; refresh(); });
    pusher.connection.bind("state_change", ({ current }) => { if (current !== "connected") live.current = false; });
    return () => { live.current = false; pusher.disconnect(); };
  }, [snapshot?.tournamentId, slug, token, refresh, permanent]);
  return error && !snapshot ? (
    <div className="overlay-error">Enlace del overlay no válido.</div>
  ) : (
    <OverlayComposition snapshot={snapshot} />
  );
}

function RemoteControl() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [activePanel, setActivePanel] = useState("score");
  const [pendingGoal, setPendingGoal] = useState(null);
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get("token") || "";
  const slug = window.location.pathname.split("/").filter(Boolean).pop();
  const refresh = useCallback(async () => {
    try {
      const data = await remoteApi(slug, token);
      setSnapshot(data);
      setError("");
    } catch (remoteError) {
      setError(remoteError.message);
    }
  }, [slug, token]);
  useEffect(() => {
    refresh();
    const stopRefresh = pollWhileVisible(refresh, 3000);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      stopRefresh();
      window.clearInterval(clockTimer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!pendingGoal) return undefined;
    const timeout = window.setTimeout(() => setPendingGoal(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [pendingGoal]);
  const send = async (action, extra = {}) => {
    setBusy(true);
    try {
      const data = await remoteApi(slug, token, "/control", {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      setSnapshot(data.snapshot);
      setError("");
    } catch (remoteError) {
      setError(remoteError.message);
    } finally {
      setBusy(false);
    }
  };
  const match = snapshot?.match;
  const score = match?.score || { home: 0, away: 0 };
  const changeScore = (side, delta) =>
    send("score_adjust", { side, delta });
  const penalties = inShootout(match);
  const shootout = shootoutOf(match);
  // Goals and kicks go on air: the first tap arms the key and the second one sends it.
  const goal = (side, team, result) => {
    const id = `${side}${result === undefined ? '' : `-${result}`}`;
    if (pendingGoal !== id) {
      setPendingGoal(id);
      return;
    }
    setPendingGoal(null);
    send(`${penalties ? 'penalty' : 'goal'}_${side}`, {
      teamName: team?.shortName || team?.name,
      scored: result,
    });
  };
  if (error && !snapshot)
    return <main className="remote-shell remote-error"><h1>Control remoto no disponible</h1><p>{error}</p></main>;
  if (snapshot?.mode && snapshot.mode !== 'sports') return <main className="remote-shell">
    <header className="remote-header"><h1>{snapshot.tournament?.name}</h1></header>
    <BroadcastControls snapshot={snapshot} send={send} busy={busy} />
    {error && <p role="alert">{error}</p>}
  </main>;
  return (
    <main className="remote-shell">
      <header className="remote-header">
        <div><span>Control remoto</span><h1>{snapshot?.tournament?.name || "Cargando"}</h1></div>
        <b>{busy ? "Enviando…" : "Conectado"}</b>
      </header>
      <section className="remote-match-card">
        <span>{match?.clock?.period || "Sin partido activo"}</span>
        <strong>{match ? clockText(match.clock, now) : "--:--"}</strong>
        <p>{match ? `${match.homeTeam?.shortName || match.homeTeam?.name} ${penalties ? `${score.home || 0} - ${score.away || 0}` : 'vs'} ${match.awayTeam?.shortName || match.awayTeam?.name}` : "Activa un partido desde la consola principal"}</p>
      </section>
      {match && <>
        {activePanel === "score" && <>
        <section className="remote-score-grid">
          {[["home", match.homeTeam], ["away", match.awayTeam]].map(([side, team]) => (
            <article key={side}>
              <span>{team?.shortName || team?.name}</span>
              {penalties ? <>
                <b>{shootout ? shootout[side].scored : 0}</b>
                {shootout && <Kicks className="c-kicks" team={shootout[side]} />}
                <div>{[[true, 'Anotó'], [false, 'Falló']].map(([result, label]) => <button key={label} className={`remote-goal ${pendingGoal === `${side}-${result}` ? "remote-goal-confirm" : ""}`} disabled={busy} onClick={() => goal(side, team, result)}>{pendingGoal === `${side}-${result}` ? "Confirmar" : label}</button>)}</div>
                <button disabled={busy || !shootout?.[side].taken} onClick={() => send("penalty_correct", { side, delta: -1 })}>Quitar último</button>
              </> : <>
                <b>{score[side] || 0}</b>
                <div><button disabled={busy} onClick={() => changeScore(side, -1)}>−</button><button disabled={busy} onClick={() => changeScore(side, 1)}>+</button></div>
                <button className={`remote-goal ${pendingGoal === side ? "remote-goal-confirm" : ""}`} disabled={busy} onClick={() => goal(side, team)}>{pendingGoal === side ? "Confirmar gol" : "Gol"}</button>
              </>}
            </article>
          ))}
        </section>
        <section className="remote-actions">
          <button className={match.clock?.running ? "remote-pause" : "remote-start"} disabled={busy} onClick={() => send(match.clock?.running ? "clock_pause" : "clock_start")}>{match.clock?.running ? "Pausar reloj" : "Iniciar reloj"}</button>
          <button disabled={busy} onClick={() => send("scoreboard", { visible: !snapshot.graphics?.scoreboardVisible })}>{snapshot.graphics?.scoreboardVisible ? "Ocultar marcador" : "Mostrar marcador"}</button>
          <button disabled={busy} onClick={() => send("clear_graphics")}>Limpiar gráficos</button>
        </section>
        </>}
        {activePanel === "scenes" && <>
        <section className="remote-scenes">
          <span>Escenas</span>
          {[['juego', 'Juego'], ['descanso', 'Descanso'], ['segundo_tiempo', '2T'], ['final', 'Final']].map(([preset, label]) => <button key={preset} disabled={busy} onClick={() => send('preset', { preset })}>{label}</button>)}
        </section>
        <section className="remote-graphics">
          <span>Gráficos y emergencia</span>
          <button disabled={busy} onClick={() => send("scoreboard", { visible: !snapshot.graphics?.scoreboardVisible })}>{snapshot.graphics?.scoreboardVisible ? "Ocultar marcador" : "Mostrar marcador"}</button>
          <button disabled={busy} onClick={() => send("clear_graphics")}>Limpiar gráficos</button>
          <button className="remote-danger" disabled={busy} onClick={() => send("hide_all")}>Apagar salida</button>
        </section>
        </>}
        {activePanel === "stats" && <>
        <section className="remote-stats">
          <span>Estadísticas rápidas</span>
          {[["corners", "Corner"], ["shots", "Remate"]].map(([field, label]) => <div key={field}><b>{label}</b><button disabled={busy} onClick={() => send("stats", { side: "home", field, delta: 1 })}>+ Local</button><button disabled={busy} onClick={() => send("stats", { side: "away", field, delta: 1 })}>+ Visita</button></div>)}
        </section>
        </>}
      </>}
      {error && <p className="remote-message">{error}</p>}
      {match && <nav className="remote-bottom-nav" aria-label="Secciones de control">
        {[['score', 'Marcador'], ['scenes', 'Escenas'], ['stats', 'Datos']].map(([panel, label]) => <button key={panel} className={activePanel === panel ? "remote-nav-active" : ""} onClick={() => setActivePanel(panel)}>{label}</button>)}
      </nav>}
    </main>
  );
}

function Login({ setAdmin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAdmin(data.admin);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <main className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <h1>Transmisor by sAIri</h1>
        <p>Control de gráficos y publicidad de CODEBRIQ Media.</p>
        <label>
          Correo
          <input
            type="email"
            value={email}
            required
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            required
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="brand-error" role="alert">{error}</p>}
        <button>Iniciar sesión</button>
      </form>
    </main>
  );
}

// Primer nivel: únicamente decisiones que se toman durante la emisión.
// Las escenas superiores resuelven el resto de la narrativa del partido.
const deck = [
  ["scoreboard", "▣  Marcador", "permanent"],
  ["gol", "⚽  Gol / goleador", "event"],
  ["yellow_card", "▰  Tarjeta amarilla", "event"],
  ["red_card", "▰  Tarjeta roja", "event"],
  ["var", "◉  Revisión VAR", "event"],
  ["alineacion_local", "◫  Once local", "main"],
  ["alineacion_visitante", "◫  Once visita", "main"],
  ["estadisticas", "▥  Estadísticas", "main"],
  ["tabla_vivo", "≡  Resultado en vivo", "main"],
  ["arbitros", "✦  Cuerpo arbitral", "main"],
  ["rotulo_jugador", "▱  Rótulo jugador", "lower"],
  ["sponsors", "◇  Rotar auspiciantes", "sponsors"],
  ["aviso", "!  Aviso al aire", "event"],
];
const modeNames = { sports: 'Fútbol', presentation: 'Presentación', irl: 'Exteriores', general: 'General' };
const playerEventTypes = new Set([
  "gol",
  "yellow_card",
  "red_card",
]);
const cueId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const cueLabel = (label) => label.replace(/^.+?\s{2}/, "");

function StatsControl({ snapshot, control, disabled }) {
  const match = snapshot?.match;
  const stats = match?.stats || {};
  const rows = [
    ["Posesión", "possession", "%", 5],
    ["Remates", "shots", "", 1],
    ["Al arco", "onTarget", "", 1],
    ["Corners", "corners", "", 1],
    ["Faltas", "fouls", "", 1],
  ];
  const update = (side, field, delta) =>
    control("stats", {
      side,
      field,
      delta,
    });
  return (
    <section className="stats-console">
      <div className="stats-console-heading">
        <div>
          <span>DATOS DE PARTIDO</span>
          <strong>Estadísticas rápidas</strong>
        </div>
        <small>Se reflejan en el gráfico Estadísticas</small>
      </div>
      <div className="stats-grid">
        {rows.map(([label, field, suffix, increment]) => (
          <div key={field} className="stat-control-row">
            <span>{label}</span>
            <div>
              <button disabled={disabled} onClick={() => update("home", field, -increment)}>
                −
              </button>
              <b>{stats?.home?.[field] ?? 0}{suffix}</b>
              <button disabled={disabled} onClick={() => update("home", field, increment)}>
                +
              </button>
            </div>
            <div>
              <button disabled={disabled} onClick={() => update("away", field, -increment)}>
                −
              </button>
              <b>{stats?.away?.[field] ?? 0}{suffix}</b>
              <button disabled={disabled} onClick={() => update("away", field, increment)}>
                +
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Dashboard({ admin, setAdmin }) {
  const [tab, setTab] = useState("events");
  const [setupSection, setSetupSection] = useState('sponsors');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [createdLink, setCreatedLink] = useState('');
  const [createdEvent, setCreatedEvent] = useState(null);
  const loadSequence = useRef(0);
  const tabsRef = useRef(null);
  // On a phone the open tab may be outside the visible strip.
  useEffect(() => { const strip = tabsRef.current, open = strip?.querySelector('[aria-pressed=true]'); if (open) strip.scrollLeft = open.offsetLeft - strip.offsetLeft - (strip.clientWidth - open.offsetWidth) / 2; }, [tab, setupSection]);
  const [tournaments, setTournaments] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [deletingMatch, setDeletingMatch] = useState(null);
  const [sponsors, setSponsors] = useState([]);
  const [sponsorEventId, setSponsorEventId] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [events, setEvents] = useState([]);
  const [notice, setNotice] = useState("");
  const [picker, setPicker] = useState(null);
  const [cueList, setCueList] = useState([]);
  const [selectedCueId, setSelectedCueId] = useState("");
  const [apiOnline, setApiOnline] = useState(null);
  const [statusNow, setStatusNow] = useState(Date.now());
  const selected =
    tournaments.find((t) => t._id === selectedId) || tournaments[0];
  const general = selected?.mode && selected.mode !== 'sports';
  const activeMatch = matches.find((m) => m._id === selected?.activeMatch?._id);
  const activeMatchId = selected?.activeMatch?._id;
  // Another device can change the match: until this panel reloads, nothing is sent to the previous one.
  const matchMoved = Boolean(activeMatchId && snapshot?.match?.id && snapshot.tournamentId === selected._id && snapshot.match.id !== activeMatchId);
  const graphics = useMemo(() => snapshot?.graphics || {}, [snapshot]);
  const overlaySeenAt = snapshot?.overlayLastSeenAt
    ? new Date(snapshot.overlayLastSeenAt).getTime()
    : 0;
  const overlayOnline = Boolean(overlaySeenAt && statusNow - overlaySeenAt < 30000);
  const selectedCue =
    cueList.find((cue) => cue.id === selectedCueId) || cueList[0] || null;
  const say = (text) => {
    setNotice(text);
    window.setTimeout(() => setNotice(""), 3000);
  };
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    try {
      const ts = await api("/tournaments");
      if (sequence !== loadSequence.current) return;
      setTournaments(ts);
      const id = ts.some(t => t._id === selectedId) ? selectedId : ts[0]?._id;
      if (!id) return;
      const isGeneral = ts.find(t => t._id === id)?.mode && ts.find(t => t._id === id).mode !== 'sports';
      const [teamData, matchData, state, playerData, sponsorData] =
        await Promise.all([
          api(`/teams?tournament=${id}`),
          isGeneral ? Promise.resolve([]) : api(`/matches?tournament=${id}`),
          api(`/tournaments/${id}/overlay-state`),
          isGeneral ? Promise.resolve([]) : api(`/players/by-tournament/${id}`),
          api(`/sponsors?tournament=${id}`),
        ]);
      if (sequence !== loadSequence.current) return;
      setTeams(teamData);
      setMatches(matchData);
      setSnapshot(state);
      setPlayers(playerData);
      setSponsors(sponsorData);
      setSponsorEventId(id);
      const active = ts.find((t) => t._id === id)?.activeMatch?._id;
      const history = active ? await api(`/matches/${active}/events`) : [];
      if (sequence === loadSequence.current) setEvents(history);
    } catch (e) {
      say(e.message);
    }
  }, [selectedId]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const id = selected?._id;
    if (!id) return undefined;
    let mounted = true;
    let seen = null;
    // Sports events poll too: the phone and other panels change the same match.
    const refresh = async () => {
      try {
        const next = await api(`/tournaments/${id}/overlay-state`);
        if (!mounted) return;
        setSnapshot(previous => !previous || previous.tournamentId !== next.tournamentId || next.revision >= previous.revision ? next : previous);
        if ((next.match?.id || null) !== (activeMatchId || null)) await load();
        else if (activeMatchId && seen !== null && seen !== next.revision) {
          const history = await api(`/matches/${activeMatchId}/events`);
          if (mounted) setEvents(history);
        }
        seen = next.revision;
      } catch { /* Connection feedback is handled by the health indicator. */ }
    };
    const stop = pollWhileVisible(refresh, 3000);
    return () => { mounted = false; stop(); };
  }, [selected?._id, activeMatchId, load]);
  useEffect(() => {
    let mounted = true;
    const checkHealth = async () => {
      try {
        const response = await fetch(`${API}/health`);
        if (mounted) setApiOnline(response.ok);
      } catch {
        if (mounted) setApiOnline(false);
      }
    };
    checkHealth();
    const healthTimer = window.setInterval(checkHealth, 10000);
    const clockTimer = window.setInterval(() => setStatusNow(Date.now()), 5000);
    return () => {
      mounted = false;
      window.clearInterval(healthTimer);
      window.clearInterval(clockTimer);
    };
  }, []);
  // Resolves to true only when the server accepted the action.
  const control = async (action, extra = {}) => {
    if (action === 'layer' && extra.field === 'sponsorBugVisible') {
      try { const result = await api(`/tournaments/${selected._id}/sponsors/control`, { method: 'POST', body: JSON.stringify({ action: extra.visible ? 'logos' : 'stop' }) }); setSnapshot(result.snapshot); return true; } catch (e) { say(e.message); return false; }
    }
    const id = selected?.activeMatch?._id;
    if (!id) {
      say("Activa primero un partido.");
      return false;
    }
    if (matchMoved) {
      say("Otro dispositivo cambió el partido. Actualizando…");
      return false;
    }
    try {
      const data = await api(`/matches/${id}/control`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      setSnapshot(data.snapshot);
    } catch (e) {
      say(e.message);
      return false;
    }
    // The action is already on air; a history failure must not report it as failed.
    try {
      setEvents(await api(`/matches/${id}/events`));
    } catch (e) {
      say(e.message);
    }
    return true;
  };
  // A prepared graphic belongs to the event and match it was prepared for.
  useEffect(() => { setCueList([]); setSelectedCueId(''); setPicker(null); }, [selected?._id, activeMatchId]);
  const addToCue = (item, data, extra = {}) => {
    const [type, label, layer] = item;
    const nextCue = {
      id: cueId(),
      type,
      label,
      layer,
      data,
      duration: layer === "event" ? 8 : extra.scene?.duration || extra.media?.config?.duration || 0,
      preparedAt: new Date().toISOString(),
      ...extra,
    };
    setCueList((list) => [...list, nextCue]);
    setSelectedCueId(nextCue.id);
  };
  const removeCue = (id) => {
    setCueList((list) => {
      const next = list.filter((cue) => cue.id !== id);
      if (selectedCueId === id) setSelectedCueId(next[0]?.id || "");
      return next;
    });
  };
  const sendMedia = async (media) => {
    const slot = freeMediaSlot(snapshot?.mediaLayers);
    if (slot === null) { say('Las 15 capas de media están al aire. Retira una para continuar.'); return false; }
    try {
      const result = await api(`/tournaments/${selected._id}/media/control`, { method: 'POST', body: JSON.stringify({ action: 'take', slot, assetId: media.assetId, config: media.config }) });
      setSnapshot(result.snapshot);
      return true;
    } catch (error) { say(error.message); return false; }
  };
  const playCue = async (cue) => {
    if (cue.preset) return control('preset', { preset: cue.preset });
    if (cue.scene) return sendBroadcast('take', { sceneId: cue.scene.id });
    if (cue.media) return sendMedia(cue.media);
    if (cue.type === "scoreboard")
      return control("scoreboard", { visible: true });
    if (cue.type === "sponsors")
      return control("layer", { field: "sponsorBugVisible", visible: true });
    return control("graphic", {
      type: cue.type,
      duration: cue.layer === "event" ? cue.duration * 1000 : 0,
      data: cue.data,
    });
  };
  const dispatchEvent = async (data, type, duration = 8000) => {
    const side = data.team === activeMatch?.homeTeam?._id ? "home" : "away";
    if (type === "gol")
      return control(side === "home" ? "goal_home" : "goal_away", {
        team: data.team,
        player: data.player,
        teamName:
          side === "home"
            ? activeMatch.homeTeam?.shortName
            : activeMatch.awayTeam?.shortName,
        duration,
        data,
      });
    if (type === "penal")
      return control(side === "home" ? "penalty_home" : "penalty_away", {
        team: data.team,
        player: data.player,
        teamName:
          side === "home"
            ? activeMatch.homeTeam?.shortName
            : activeMatch.awayTeam?.shortName,
        scored: data.scored,
        duration,
        data,
      });
    return control("graphic", {
      type,
      duration,
      team: data.team,
      player: data.player,
      playerIn: data.playerIn,
      playerOut: data.playerOut,
      data,
    });
  };
  const takeCue = async () => {
    if (!selectedCue) return;
    const cue = selectedCue;
    try {
      const sent = playerEventTypes.has(cue.type)
        ? await dispatchEvent(cue.data, cue.type, cue.duration * 1000)
        : await playCue(cue);
      if (!sent) return;
      const nextCue = cueList.find((item) => item.id !== cue.id);
      setCueList((list) => list.filter((item) => item.id !== cue.id));
      setSelectedCueId(nextCue?.id || "");
      say(`${cueLabel(cue.label)} enviado al aire.`);
    } catch (error) {
      say(error.message);
    }
  };
  const eventCreated = async ({ tournament, overlayUrl, match, warning }) => {
    setCreatingEvent(false);
    setSelectedId(tournament._id);
    setSetupSection(match || (tournament.mode || 'sports') !== 'sports' ? 'production' : 'teams');
    setTab('setup');
    setCreatedLink(`${window.location.origin}${overlayUrl}`);
    setCreatedEvent({ id: tournament._id, name: tournament.name, match });
    await load();
    say(warning || 'Evento creado. Envíalo a la salida de OBS cuando esté listo.');
  };
  const deleteTournament = async () => {
    if (deleteBusy || deleteConfirmation.trim() !== selected.name) return;
    setDeleteBusy(true); setDeleteError('');
    try {
      await api(`/tournaments/${selected._id}`, { method: 'DELETE', body: JSON.stringify({ confirmation: deleteConfirmation.trim() }) });
      const remaining = tournaments.filter(t => t._id !== selected._id);
      ++loadSequence.current;
      setTournaments(remaining); setSelectedId(remaining[0]?._id || '');
      setSnapshot(null); setSponsors([]); setDeleteOpen(false); setDeleteConfirmation(''); setTab('events');
      say('Evento eliminado.');
    } catch (e) { setDeleteError(e.message); }
    finally { setDeleteBusy(false); }
  };
  const sendBroadcast = async (action, extra = {}) => {
    if (broadcastBusy || !selected) return false;
    setBroadcastBusy(true);
    try {
      const result = await api(`/tournaments/${selected._id}/broadcast/control`, { method: 'POST', body: JSON.stringify({ action, ...extra }) });
      setSnapshot(result.snapshot);
      say('Salida actualizada.');
      return true;
    } catch (error) { say(error.message); return false; }
    finally { setBroadcastBusy(false); }
  };
  const create = async (e, type) => {
    e.preventDefault();
    if (!selected) return;
    const f = new FormData(e.target);
    const body =
      type === "teams"
        ? {
            tournament: selected._id,
            name: f.get("name"),
            shortName: f.get("shortName"),
            code: f.get("code"),
          }
        : type === "players"
          ? {
              team: f.get("team"),
              fullName: f.get("name"),
              sportsName: f.get("sportsName"),
              number: Number(f.get("number")),
              position: f.get("position"),
            }
          : {
              tournament: selected._id,
              homeTeam: f.get("home"),
              awayTeam: f.get("away"),
              stadium: f.get("stadium"),
              round: f.get("round"),
            };
    try {
      await api(`/${type}`, { method: "POST", body: JSON.stringify(body) });
      e.target.reset();
      await load();
    } catch (err) {
      say(err.message);
    }
  };
  const activate = async (id) => {
    await api(`/tournaments/${selected._id}/active-match`, {
      method: "POST",
      body: JSON.stringify({ matchId: id }),
    });
    await load();
    say(`Ahora controlas ${matchName(matches.find((m) => m._id === id))}.`);
    return true;
  };
  const copyUrl = async () => {
    try {
      const data = await api('/obs/output');
      setCreatedLink(`${window.location.origin}${data.overlayUrl}`);
      await navigator.clipboard.writeText(
        `${window.location.origin}${data.overlayUrl}`,
      );
      say("Enlace fijo de OBS copiado. La dirección se conserva.");
    } catch (e) {
      say(e.message);
    }
  };
  const copyRemoteUrl = async () => {
    if (!window.confirm("Esto invalida el enlace remoto anterior. ¿Continuar?")) return;
    try {
      const data = await api(`/tournaments/${selected._id}/remote-token`, {
        method: "POST",
      });
      await navigator.clipboard.writeText(
        `${window.location.origin}${data.remoteUrl}`,
      );
      say("Enlace seguro de control remoto copiado.");
    } catch (error) {
      say(error.message);
    }
  };
  const undoLastAction = async () => {
    const id = selected?.activeMatch?._id;
    if (!id) return say("Activa primero un partido.");
    if (matchMoved) return say("Otro dispositivo cambió el partido. Actualizando…");
    try {
      const data = await api(`/matches/${id}/undo`, { method: "POST" });
      setSnapshot(data.snapshot);
      setEvents(await api(`/matches/${id}/events`));
      say("Última acción reversible deshecha.");
    } catch (error) {
      say(error.message);
    }
  };
  useEffect(() => {
    const handler = (e) => {
      if (general || tab !== 'live') return;
      if (picker || isInput(e.target)) return;
      const goalType = inShootout(snapshot?.match) ? 'penal' : 'gol';
      const map = {
        " ": () =>
          control(snapshot?.match?.clock?.running ? "clock_pause" : "clock_start"),
        h: () => setPicker({ type: goalType, label: "Gol local", team: activeMatch?.homeTeam?._id }),
        v: () => setPicker({ type: goalType, label: "Gol visitante", team: activeMatch?.awayTeam?._id }),
        t: () => takeCue(),
        m: () => control("scoreboard", { visible: !graphics.scoreboardVisible }),
        Escape: () => control("hide_graphic"),
        z: () => undoLastAction(),
      };
      if (map[e.key]) {
        e.preventDefault();
        map[e.key]();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setAdmin(null); };
  const shell = { admin, notice, online: apiOnline, onNavigate: next => { setCreatingEvent(false); setTab(next); }, onLogout: logout };
  if (tab === 'teams' || tab === 'sponsors' || tab === 'events' || !selected) {
    const section = ['teams', 'sponsors'].includes(tab) ? tab : 'events';
    const creating = section === 'events' && creatingEvent;
    return (
      <WorkspaceShell {...shell} section={section} title={creating ? 'Nuevo evento' : { teams: 'Equipos', sponsors: 'Auspiciantes', events: 'Eventos' }[section]}>
        {section === 'teams' ? <TeamLibrary api={api} apiBase={API} onSaved={load} /> : section === 'sponsors' ? <SponsorLibrary api={api} apiBase={API} onSaved={load} /> : creating ? <EventCreator api={api} apiBase={API} onCreated={eventCreated} onCancel={() => setCreatingEvent(false)} /> : <>
          <div className="ws-lead-row"><p className="ws-lead">Abre el control para emitir, o configura el evento antes de la transmisión.</p>{tournaments.length > 0 && <button onClick={() => setCreatingEvent(true)}>+ Crear evento</button>}</div>
          {tournaments.length ? <div className="event-card-grid">{tournaments.map(event => <article className="event-card" key={event._id}>
            <div className="event-card-heading"><span className="brand-avatar">{event.logo?.secureUrl ? <img src={event.logo.secureUrl} alt="" /> : <span>{event.name.slice(0, 2).toUpperCase()}</span>}</span><div><h2>{event.name}</h2><p>{[modeNames[event.mode] || modeNames.sports, event.season].filter(Boolean).join(' · ')}</p></div></div>
            <div className="event-card-actions"><button onClick={() => { setSelectedId(event._id); setTab('live'); }}>Control en vivo</button><button className="outline" onClick={() => { setSelectedId(event._id); setTab('setup'); }}>Configurar evento</button></div></article>)}</div> : <div className="brand-empty"><h3>Crea tu primer evento</h3><p>Un partido, un campeonato, una entrevista o una transmisión en exteriores.</p><button onClick={() => setCreatingEvent(true)}>+ Crear evento</button></div>}
        </>}
      </WorkspaceShell>
    );
  }
  const openTab = tab === 'theme' ? 'theme' : setupSection;
  const applySnapshot = next => setSnapshot(previous => !previous || previous.tournamentId !== next.tournamentId || next.revision >= previous.revision ? next : previous);
  if (tab === 'live')
    return (
      <main className="console-shell">
        <ProductionConsole key={selected._id} tournament={selected} tournaments={tournaments} general={Boolean(general)}
          snapshot={!snapshot?.tournamentId || snapshot.tournamentId === selected._id ? snapshot : null} matches={sponsorEventId === selected._id ? matches : null} overlayOnline={overlayOnline} apiOnline={apiOnline} notice={notice}
          sponsors={sponsorEventId === selected._id ? sponsors : []} sponsorsLoading={sponsorEventId !== selected._id} events={events}
          deck={deck.map(([type, label, layer]) => [type, cueLabel(label), layer])} cues={cueList} selectedCue={selectedCue} api={api}
          actions={{ control, sendBroadcast, applySnapshot, takeCue, undo: undoLastAction, activateMatch: activate, pick: setPicker, addCue: addToCue, removeCue, selectCue: setSelectedCueId, clearCues: () => { setCueList([]); setSelectedCueId(''); } }}
          stats={<StatsControl snapshot={snapshot} control={control} disabled={!activeMatch} />}
          replayPanel={<ReplayPanel tournament={selected} api={api} onConfigure={() => { setSetupSection('replay'); setTab('setup'); }} />}
          audioPanel={<ObsAudioPanel tournament={selected} api={api} />}
          createdLink={createdLink} onReload={load} onConfigure={section => { setSetupSection(section); setTab('setup'); }} onNavigate={setTab} onSelectEvent={setSelectedId}
          onCopyOutput={copyUrl} onCopyRemote={copyRemoteUrl} onLogout={logout} />
        {picker && <PlayerSheet key={`${picker.type}-${picker.team || ''}`} picker={picker} match={activeMatch} score={snapshot?.match?.score} minute={Math.floor(seconds(snapshot?.match?.clock, Date.now()) / 60)} players={players} error={notice}
          onCancel={() => setPicker(null)}
          onSubmit={async data => { if (picker.queueItem) addToCue(picker.queueItem, data); else if (!await dispatchEvent(data, picker.type)) return; setPicker(null); }} />}
      </main>
    );
  const tabs = [['sponsors', 'Auspiciantes del evento'], ['teams', 'Equipos del evento'], ['production', general ? 'Gráficos del evento' : 'Partidos y jugadores'], ['media', 'Archivos y capas'], ['replay', 'Repeticiones'], ['output', 'Salida OBS'], ['theme', 'Marca y tema']];
  const teamOptions = teams.map(team => <option key={team._id} value={team._id}>{team.name}</option>);
  return (
    <>
      <WorkspaceShell {...shell} section={tab} title={selected.name} detail={general ? 'Preparación de la transmisión' : 'Preparación del partido'} event={selected} tournaments={tournaments} received={Boolean(snapshot)} onSelectEvent={setSelectedId} onCopyOutput={copyUrl} onCopyRemote={copyRemoteUrl}>
        {createdLink && <section className="ws-menu is-link" aria-label="Enlace de la nueva transmisión">
          {createdEvent?.id === selected._id && <div className="ws-created">
            <div><h2>{createdEvent.name} está creado</h2><p>{createdEvent.match ? `${createdEvent.match}: el marcador ya está preparado. Revisa abajo la alineación y los árbitros.` : general ? 'Completa abajo los textos de tus gráficos.' : 'Agrega los equipos y crea el partido para usar el marcador.'}</p></div>
            {(createdEvent.match || general) && <button onClick={() => setTab('live')}>Abrir Control en vivo</button>}
          </div>}
          <strong>Enlace permanente de OBS, el mismo para todos tus eventos</strong>
          <input aria-label="Enlace OBS" readOnly value={createdLink} onFocus={event => event.target.select()} />
          <button className="outline" onClick={async () => { try { await navigator.clipboard.writeText(createdLink); say('Enlace copiado.'); } catch { say('Selecciona el enlace y cópialo manualmente.'); } }}>Copiar enlace</button>
          <button className="outline" onClick={() => setCreatedLink('')}>Ya lo guardé</button>
        </section>}
        <nav ref={tabsRef} className="configuration-tabs" aria-label="Configuración del evento">{tabs.map(([key, label]) => <button type="button" key={key} aria-pressed={openTab === key} onClick={() => { if (key === 'theme') return setTab('theme'); setSetupSection(key); setTab('setup'); }}>{label}</button>)}</nav>
        {tab === "theme" ? (
          <ThemeManager key={selected._id} tournament={selected} onSaved={load} say={say} />
        ) : (
          <section className="event-configuration">
            <section className="setup-grid">
            {setupSection === 'teams' ? <EventTeams key={selected._id} tournament={selected} teams={sponsorEventId === selected._id ? teams : []} api={api} onSaved={load} onOpenLibrary={() => setTab('teams')} /> : setupSection === 'output' ? <OutputSettings api={api} /> : setupSection === 'replay' ? <ReplayBranding key={selected._id} tournament={selected} api={api} /> : setupSection === 'media' ? <MediaStudio initiallyOpen key={selected._id} tournament={selected} snapshot={snapshot} api={api} preview={<ResponsivePreview snapshot={snapshot} className="preview-frame" />} onSnapshot={setSnapshot} /> : setupSection === 'sponsors' ? <EventSponsors key={selected._id} tournament={selected} sponsors={sponsorEventId === selected._id ? sponsors : []} api={api} onSaved={load} onOpenLibrary={() => setTab('sponsors')} /> : general ? <BroadcastEditor key={selected._id} tournament={selected} api={api} onSaved={load} onCreated={result => { setSelectedId(result.tournament._id); setCreatedLink(`${window.location.origin}${result.overlayUrl}`); }} /> : <>
            <Config title="Jugadores" onSubmit={(e) => create(e, "players")}>
              <label>Equipo<select name="team" required><option value="">Elegir equipo</option>{teamOptions}</select></label>
              <label>Nombre completo<input name="name" required /></label>
              <label>Nombre deportivo<input name="sportsName" placeholder="El que aparece en pantalla" /></label>
              <label>Número<input name="number" type="number" /></label>
              <label>Posición<input name="position" /></label>
            </Config>
            <Records
              title="Jugadores registrados"
              items={players}
              text={(item) =>
                `${item.sportsName || item.fullName} · #${item.number ?? "—"}`
              }
            />
            <Config title="Partido" onSubmit={(e) => create(e, "matches")}>
              <label>Local<select name="home" required><option value="">Elegir equipo</option>{teamOptions}</select></label>
              <label>Visitante<select name="away" required><option value="">Elegir equipo</option>{teamOptions}</select></label>
              <label>Estadio<input name="stadium" /></label>
              <label>Jornada o fase<input name="round" /></label>
            </Config>
            <Records
              title="Agenda"
              items={matches}
              text={(item) =>
                `${item.homeTeam?.shortName} vs ${item.awayTeam?.shortName}`
              }
              action={(item) => (<div className="record-actions">
                <button className="link" onClick={() => activate(item._id).catch((e) => say(e.message))}>
                  {selected.activeMatch?._id === item._id
                    ? "Activo"
                    : "Activar"}
                </button>
                <button className="link danger-link" aria-label={`Eliminar ${matchName(item)}`} onClick={() => setDeletingMatch(item)}>Eliminar</button>
              </div>)}
            />
            <MatchSheet key={selected.activeMatch?._id || 'none'} match={matches.find(item => item._id === selected.activeMatch?._id)} players={players} api={api} onSaved={load} say={say} />
            </>}
            </section>
            <details className="event-danger-zone"><summary>Eliminar este evento</summary><p>Se eliminarán los partidos e historial del evento. Tus equipos, jugadores, auspiciantes y archivos compartidos se conservan en sus bibliotecas.</p><button className="outline danger-link" onClick={() => { setDeleteOpen(true); setDeleteConfirmation(''); setDeleteError(''); }}>Eliminar {selected.name}</button></details>
          </section>
        )}
      </WorkspaceShell>
      {deletingMatch && <DeleteMatch key={deletingMatch._id} match={deletingMatch} api={api} onClose={() => setDeletingMatch(null)} onDeleted={async () => { setDeletingMatch(null); await load(); say('Partido eliminado.'); }} />}
      {deleteOpen && <div className="ws delete-event-backdrop"><section className="delete-event-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-event-title"><h2 id="delete-event-title">Eliminar {selected.name}</h2><p>Esta acción es irreversible. Se eliminarán los partidos e historial del evento. Tus equipos, jugadores, auspiciantes y archivos compartidos se conservan.</p><form onSubmit={event => { event.preventDefault(); deleteTournament(); }}><label>Escribe el nombre del evento para confirmar<input autoFocus value={deleteConfirmation} disabled={deleteBusy} onChange={event => setDeleteConfirmation(event.target.value)} autoComplete="off" /></label><p className="delete-event-name">{selected.name}</p>{deleteError && <p className="brand-error" role="alert">{deleteError}</p>}<div className="delete-event-actions"><button type="button" className="outline" disabled={deleteBusy} onClick={() => setDeleteOpen(false)}>Cancelar</button><button type="submit" className="danger" disabled={deleteBusy || deleteConfirmation.trim() !== selected.name}>{deleteBusy ? 'Eliminando…' : 'Eliminar definitivamente'}</button></div></form></section></div>}
    </>
  );
}

function Config({ title, children, onSubmit }) {
  return (
    <section className="resource">
      <h2>{title}</h2>
      <form onSubmit={onSubmit}>
        <fieldset className="config-fields">{children}
        <button>Guardar</button></fieldset>
      </form>
    </section>
  );
}
function Records({ title, items, text, action }) {
  return (
    <section className="record-list">
      <h2>{title}</h2>
      {items.length ? (
        items.map((item) => (
          <article key={item._id}>
            <span>{text(item)}</span>
            {action?.(item)}
          </article>
        ))
      ) : (
        <p>Sin registros todavía.</p>
      )}
    </section>
  );
}

function ThemeManager({ tournament, onSaved, say }) {
  const [colors, setColors] = useState({ ...eventThemes[0][1], ...(tournament.colors || {}) });
  const [logo, setLogo] = useState(tournament.logo || null);
  const [logoFile, setLogoFile] = useState(null);
  const uploadLogo = async () => logoFile ? uploadEventLogo(logoFile, API) : logo;
  const save = async (event) => {
    event.preventDefault();
    try {
      const nextLogo = await uploadLogo();
      await api(`/tournaments/${tournament._id}`, {
        method: "PUT",
        body: JSON.stringify({ colors, logo: nextLogo }),
      });
      setLogo(nextLogo);
      setLogoFile(null);
      await onSaved();
      say("Tema y marca del torneo sincronizados con OBS.");
    } catch (error) {
      say(error.message);
    }
  };
  return (
    <section className="theme-manager">
      <div className="theme-intro">
        <h2>Marca y tema del evento</h2>
        <p>Los colores y el logo se aplican a la fuente de OBS, a las pantallas y a todos los gráficos del torneo seleccionado.</p>
        {(!tournament.mode || tournament.mode === 'sports') && <a className="football-gallery-link" href="/football-preview.html" target="_blank" rel="noreferrer">Ver diseños de fútbol</a>}
      </div>
      <div className="theme-presets" aria-label="Temas rápidos">
        {eventThemes.map(([name, value]) => (
          <button key={name} className="outline" type="button" onClick={() => setColors(value)}>
            <i style={{ background: value.primary, borderColor: value.accent }} /> {name}
          </button>
        ))}
      </div>
      <form className="theme-grid" onSubmit={save}>
        <section className="theme-form resource">
          <h2>Paleta de emisión</h2>
          <div className="color-fields">
            {[
              ["primary", "Color principal"],
              ["secondary", "Color secundario"],
              ["accent", "Acento"],
              ["text", "Texto"],
              ["background", "Fondo de placas"],
            ].map(([field, label]) => (
              <label key={field}>
                {label}
                <span className="color-input">
                  <input
                    type="color"
                    value={colors[field]}
                    onChange={(event) => setColors({ ...colors, [field]: event.target.value })}
                  />
                  <b>{colors[field]}</b>
                </span>
              </label>
            ))}
          </div>
          <label className="file-field">
            Logo del evento
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(event) => setLogoFile(event.target.files?.[0] || null)}
            />
          </label>
          <button>Guardar identidad</button>
        </section>
        <section className="theme-preview-card" style={{ "--preview-primary": colors.primary, "--preview-accent": colors.accent, "--preview-text": colors.text, "--preview-background": colors.background }}>
          <span>Zona segura, 16:9</span>
          <div className="theme-preview-scorebug">
            <b>{tournament.name}</b>
            <strong>LOCAL <em>0 - 0</em> VISITA</strong>
          </div>
          <div className="theme-preview-lower">
            {logo?.secureUrl ? <img src={logo.secureUrl} alt="Logo del torneo" /> : <i>{tournament.name.slice(0, 2).toUpperCase()}</i>}
            <div><span>TRANSMISIÓN OFICIAL</span><b>{tournament.name}</b></div>
          </div>
          <p>Previsualización de contraste y márgenes seguros para la fuente de navegador de OBS.</p>
        </section>
      </form>
    </section>
  );
}

export default function App() {
  const overlay = window.location.pathname.startsWith("/overlay/torneo/") || window.location.pathname.replace(/\/+$/, '') === '/overlay/programa';
  const remote = window.location.pathname.startsWith("/control-remoto/");
  const [admin, setAdmin] = useState(undefined);
  useEffect(() => {
    if (!overlay && !remote)
      api("/auth/me")
        .then((data) => setAdmin(data.admin))
        .catch(() => setAdmin(null));
  }, [overlay, remote]);
  if (overlay) return <Overlay />;
  if (remote) return <RemoteControl />;
  if (admin === undefined) return <div className="loading">Cargando…</div>;
  return admin ? (
    <Dashboard admin={admin} setAdmin={setAdmin} />
  ) : (
    <Login setAdmin={setAdmin} />
  );
}
