import { TeamLibrary, EventTeams, TeamSelection } from './components/overlay/TeamWorkspace';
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
import OverlayComposition from "./components/overlay/OverlayComposition";
import ResponsivePreview from './components/overlay/ResponsivePreview';
import ProductionConsole from './components/console/ProductionConsole';
import PlayerSheet from './components/console/PlayerSheet';
import { BroadcastControls, BroadcastEditor, TransmissionFields } from "./components/overlay/BroadcastStudio";
import './mobile.css';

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
  const slug = window.location.pathname.split("/").filter(Boolean).pop();
  const refresh = useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    const version = ++request.current;
    try {
      const data = await api(
        permanent ? `/overlay/output?token=${encodeURIComponent(token)}` : `/overlay/tournaments/${encodeURIComponent(slug)}?token=${encodeURIComponent(token)}`,
      );
      if (version !== request.current) return;
      const next = permanent ? data.snapshot : data;
      if (permanent) outputRevision.current = data.outputRevision;
      setSnapshot(previous => {
        const value = !previous || !next || previous.tournamentId !== next.tournamentId || next.revision >= previous.revision ? next : previous;
        observed.current = value; return value;
      });
      setError("");
    } catch (e) {
      if (version !== request.current) return;
      setError(e.message);
      if (permanent && e.message.includes('HTTP 403')) { observed.current = null; setSnapshot(null); }
    } finally { fetching.current = false; }
  }, [slug, token, permanent]);
  // Pusher entrega el cambio inmediato; este sondeo corto es la recuperación cuando
  // Pusher no está configurado o se pierde una notificación.
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    if (!slug || !token) return undefined;
    const heartbeat = () =>
      api(
        permanent ? `/overlay/output/heartbeat?token=${encodeURIComponent(token)}` : `/overlay/tournaments/${encodeURIComponent(slug)}/heartbeat?token=${encodeURIComponent(token)}`,
        { method: "POST", ...(permanent ? { body: JSON.stringify({ outputRevision: outputRevision.current, tournamentId: observed.current?.tournamentId, stateRevision: observed.current?.revision }) } : {}) },
      ).catch(() => undefined);
    heartbeat();
    const id = window.setInterval(heartbeat, permanent ? 4000 : 12000);
    return () => window.clearInterval(id);
  }, [slug, token, permanent]);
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
    channel.bind("overlay-invalidated", refresh);
    channel.bind("overlay-state", next => setSnapshot(old => {
      const value = old?.tournamentId === next.tournamentId && next.revision > old.revision ? next : old;
      observed.current = value; return value;
    }));
    return () => pusher.disconnect();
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
    const refreshTimer = window.setInterval(refresh, 3000);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(refreshTimer);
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
  const goal = (side, team) => {
    if (pendingGoal !== side) {
      setPendingGoal(side);
      return;
    }
    setPendingGoal(null);
    send(side === "home" ? "goal_home" : "goal_away", {
      teamName: team?.shortName || team?.name,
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
        <div><span>CONTROL REMOTO SEGURO</span><h1>{snapshot?.tournament?.name || "Cargando"}</h1></div>
        <b>{busy ? "ENVIANDO" : "● CONECTADO"}</b>
      </header>
      <section className="remote-match-card">
        <span>{match?.clock?.period || "Sin partido activo"}</span>
        <strong>{match ? clockText(match.clock, now) : "--:--"}</strong>
        <p>{match ? `${match.homeTeam?.shortName || match.homeTeam?.name} vs ${match.awayTeam?.shortName || match.awayTeam?.name}` : "Activa un partido desde la consola principal"}</p>
      </section>
      {match && <>
        {activePanel === "score" && <>
        <section className="remote-score-grid">
          {[["home", match.homeTeam], ["away", match.awayTeam]].map(([side, team]) => (
            <article key={side}>
              <span>{team?.shortName || team?.name}</span>
              <b>{score[side] || 0}</b>
              <div><button disabled={busy} onClick={() => changeScore(side, -1)}>−</button><button disabled={busy} onClick={() => changeScore(side, 1)}>+</button></div>
              <button className={`remote-goal ${pendingGoal === side ? "remote-goal-confirm" : ""}`} disabled={busy} onClick={() => goal(side, team)}>{pendingGoal === side ? "CONFIRMAR GOL" : "GOL"}</button>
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
          <span>ESCENAS</span>
          {[['juego', 'Juego'], ['descanso', 'Descanso'], ['segundo_tiempo', '2T'], ['final', 'Final']].map(([preset, label]) => <button key={preset} disabled={busy} onClick={() => send('preset', { preset })}>{label}</button>)}
        </section>
        <section className="remote-graphics">
          <span>GRÁFICOS Y EMERGENCIA</span>
          <button disabled={busy} onClick={() => send("scoreboard", { visible: !snapshot.graphics?.scoreboardVisible })}>{snapshot.graphics?.scoreboardVisible ? "Ocultar marcador" : "Mostrar marcador"}</button>
          <button disabled={busy} onClick={() => send("clear_graphics")}>Limpiar gráficos</button>
          <button className="remote-danger" disabled={busy} onClick={() => send("hide_all")}>Apagar salida</button>
        </section>
        </>}
        {activePanel === "stats" && <>
        <section className="remote-stats">
          <span>ESTADÍSTICAS RÁPIDAS</span>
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
        <span className="eyebrow">CODEBRIQ MEDIA</span>
        <h1>
          Imbabura
          <br />
          <i>en Vivo</i>
        </h1>
        <p>Centro de control de gráficos.</p>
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
        {error && <p className="form-error">{error}</p>}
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
  const [createEventError, setCreateEventError] = useState('');
  const createEventLock = useRef(false);
  const [deleteError, setDeleteError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [createdLink, setCreatedLink] = useState('');
  const loadSequence = useRef(0);
  const [tournaments, setTournaments] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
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
        if (activeMatchId && seen !== null && seen !== next.revision) {
          const history = await api(`/matches/${activeMatchId}/events`);
          if (mounted) setEvents(history);
        }
        seen = next.revision;
      } catch { /* Connection feedback is handled by the health indicator. */ }
    };
    const timer = window.setInterval(refresh, 3000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [selected?._id, activeMatchId]);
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
      say("Selecciona primero el partido activo.");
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
  // A prepared graphic belongs to the event it was prepared for.
  useEffect(() => { setCueList([]); setSelectedCueId(''); setPicker(null); }, [selected?._id]);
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
  const createTournament = async (e) => {
    e.preventDefault();
    if (createEventLock.current) return;
    const element = e.currentTarget;
    const form = new FormData(element);
    createEventLock.current = true; setCreatingEvent(true); setCreateEventError('');
    try {
      const logo = await uploadEventLogo(form.get('eventLogo'), API);
      const result = await api("/tournaments", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          mode: form.get("mode") || 'sports',
          season: form.get("season"),
          slug: form.get("slug"),
          teamIds: form.getAll('teamIds'),
          logo,
        }),
      });
      element.reset();
      setSelectedId(result.tournament._id);
      setTab('setup');
      setCreatedLink(`${window.location.origin}${result.overlayUrl}`);
      await load();
      say("Evento creado. Envíalo a la salida de OBS cuando esté listo.");
    } catch (err) {
      setCreateEventError(err.message);
    } finally { createEventLock.current = false; setCreatingEvent(false); }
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
    say("Partido activo actualizado; OBS mantiene la misma URL.");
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
    if (!id) return say("Selecciona primero el partido activo.");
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
      const map = {
        " ": () =>
          control(snapshot?.match?.clock?.running ? "clock_pause" : "clock_start"),
        h: () => setPicker({ type: "gol", label: "Gol local", team: activeMatch?.homeTeam?._id }),
        v: () => setPicker({ type: "gol", label: "Gol visitante", team: activeMatch?.awayTeam?._id }),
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
  if (tab === 'teams' || tab === 'sponsors' || tab === 'events' || !selected)
    return (
      <main className="app-shell global-workspace">
        <aside>
          <div className="brand">
            IMBABURA <i>EN VIVO</i>
          </div>
          <small>{admin.name}</small>
          <span className="navigation-label">ORGANIZACIÓN</span>
          <button data-section="events" aria-current={!['sponsors', 'teams'].includes(tab) ? 'page' : undefined} className={`sidebar-nav ${!['sponsors', 'teams'].includes(tab) ? 'nav-active' : 'outline'}`} onClick={() => setTab('events')}>Eventos</button>
          <button data-section="sponsors" aria-current={tab === 'sponsors' ? 'page' : undefined} className={`sidebar-nav ${tab === 'sponsors' ? 'nav-active' : 'outline'}`} onClick={() => setTab('sponsors')}>Auspiciantes</button>
          <button data-section="teams" aria-current={tab === 'teams' ? 'page' : undefined} className={`sidebar-nav ${tab === 'teams' ? 'nav-active' : 'outline'}`} onClick={() => setTab('teams')}>Equipos</button>
          <button className="outline sidebar-exit" onClick={async () => { await api('/auth/logout', { method: 'POST' }); setAdmin(null); }}>Cerrar sesión</button>
        </aside>
        <section className="workspace">
          {notice && <div className="toast" role="status">{notice}</div>}
          <header><div><span className="eyebrow">CENTRO DE PRODUCCIÓN</span><h1>{tab === 'teams' ? 'Equipos' : tab === 'sponsors' ? 'Auspiciantes' : 'Eventos y campeonatos'}</h1></div><div className="workspace-tools">{apiOnline === false && <span className="status status-offline" role="status">Sin conexión</span>}<button className="outline mobile-menu-toggle" aria-expanded={menuOpen} aria-controls="global-session-menu" onClick={() => setMenuOpen(!menuOpen)}>Más</button></div></header>
          {menuOpen && <section id="global-session-menu" className="workspace-menu" aria-label="Cuenta y sesión"><strong>{admin.name}</strong><button className="outline" onClick={async () => { await api('/auth/logout', { method: 'POST' }); setAdmin(null); }}>Cerrar sesión</button></section>}
          {tab === 'teams' ? <TeamLibrary api={api} apiBase={API} onSaved={load} /> : tab === 'sponsors' ? <SponsorLibrary api={api} apiBase={API} onSaved={load} /> : <>
            <div className="section-heading"><div><h2>Organiza tu próxima transmisión</h2><p>Configura cada evento, elige sus auspiciantes y abre el control cuando estés listo para emitir.</p></div><span className="brand-count">{tournaments.length} eventos</span></div>
            {tournaments.length ? <div className="event-card-grid">{tournaments.map(event => <article className="event-card" key={event._id}><span className="eyebrow">{!event.mode || event.mode === 'sports' ? 'CAMPEONATO' : 'EVENTO'}</span><h2>{event.name}</h2><p>{event.season || 'Producción independiente'}</p><div className="event-card-actions"><button onClick={() => { setSelectedId(event._id); setTab('setup'); }}>Configurar evento</button><button className="outline" onClick={() => { setSelectedId(event._id); setTab('live'); }}>Control en vivo</button></div></article>)}</div> : <div className="brand-empty"><h3>Crea tu primer evento</h3><p>Puedes preparar tus marcas en Auspiciantes antes de organizar una transmisión.</p></div>}
            <details className="event-create" open={!tournaments.length || undefined}><summary>+ Crear evento o campeonato</summary><Config title="Nuevo evento" onSubmit={createTournament} busy={creatingEvent} error={createEventError}><TransmissionFields /><TeamSelection api={api} /></Config></details>
          </>}
        </section>
      </main>
    );
  const applySnapshot = next => setSnapshot(previous => !previous || previous.tournamentId !== next.tournamentId || next.revision >= previous.revision ? next : previous);
  if (tab === 'live')
    return (
      <main className="console-shell">
        <ProductionConsole key={selected._id} tournament={selected} tournaments={tournaments} general={Boolean(general)}
          snapshot={!snapshot?.tournamentId || snapshot.tournamentId === selected._id ? snapshot : null} overlayOnline={overlayOnline} apiOnline={apiOnline} notice={notice}
          sponsors={sponsorEventId === selected._id ? sponsors : []} sponsorsLoading={sponsorEventId !== selected._id} events={events}
          deck={deck.map(([type, label, layer]) => [type, cueLabel(label), layer])} cues={cueList} selectedCue={selectedCue} api={api}
          actions={{ control, sendBroadcast, applySnapshot, takeCue, undo: undoLastAction, pick: setPicker, addCue: addToCue, removeCue, selectCue: setSelectedCueId, clearCues: () => { setCueList([]); setSelectedCueId(''); } }}
          stats={<StatsControl snapshot={snapshot} control={control} disabled={!activeMatch} />}
          replayPanel={<ReplayPanel tournament={selected} api={api} onConfigure={() => { setSetupSection('replay'); setTab('setup'); }} />}
          audioPanel={<ObsAudioPanel tournament={selected} api={api} />}
          createdLink={createdLink} onReload={load} onConfigure={section => { setSetupSection(section); setTab('setup'); }} onNavigate={setTab} onSelectEvent={setSelectedId}
          onCopyOutput={copyUrl} onCopyRemote={copyRemoteUrl} onLogout={async () => { await api('/auth/logout', { method: 'POST' }); setAdmin(null); }} />
        {picker && <PlayerSheet key={`${picker.type}-${picker.team || ''}`} picker={picker} match={activeMatch} score={snapshot?.match?.score} minute={Math.floor(seconds(snapshot?.match?.clock, Date.now()) / 60)} players={players} error={notice}
          onCancel={() => setPicker(null)}
          onSubmit={async data => { if (picker.queueItem) addToCue(picker.queueItem, data); else if (!await dispatchEvent(data, picker.type)) return; setPicker(null); }} />}
      </main>
    );
  return (
    <main className="app-shell">
      <aside>
        <div className="brand">
          IMBABURA <i>EN VIVO</i>
        </div>
        <small>{admin.name}</small>
        <span className="navigation-label">ORGANIZACIÓN</span>
        <button data-section="events" className="sidebar-nav outline" onClick={() => setTab('events')}>Eventos</button>
        <button data-section="sponsors" className="sidebar-nav outline" onClick={() => setTab('sponsors')}>Auspiciantes</button>
          <button data-section="teams" aria-current={tab === 'teams' ? 'page' : undefined} className={`sidebar-nav ${tab === 'teams' ? 'nav-active' : 'outline'}`} onClick={() => setTab('teams')}>Equipos</button>
        <span className="navigation-label">EVENTO SELECCIONADO</span>
        <button
          data-section="live"
          className="sidebar-nav outline"
          onClick={() => setTab("live")}
        >
          ◉ Control en vivo
        </button>
        <button
          data-section="setup"
          aria-current={['setup', 'theme'].includes(tab) ? 'page' : undefined}
          className={`sidebar-nav ${['setup', 'theme'].includes(tab) ? "nav-active" : "outline"}`}
          onClick={() => setTab("setup")}
        >
          Configurar evento
        </button>
        <button
          data-section="theme"
          className={`sidebar-nav ${tab === "theme" ? "nav-active" : "outline"}`}
          onClick={() => setTab("theme")}
        >
          Marca y tema
        </button>
        <button className="outline sidebar-action" onClick={copyUrl}>
          Copiar enlace fijo de OBS
        </button>
        <button className="outline sidebar-action" onClick={copyRemoteUrl}>
          Regenerar enlace remoto
        </button>
        <button
          className="outline sidebar-exit"
          onClick={async () => {
            await api("/auth/logout", { method: "POST" });
            setAdmin(null);
          }}
        >
          Cerrar sesión
        </button>
        <div className="tournament-list">
          {tournaments.map((t) => (
            <button
              key={t._id}
              className={t._id === selected?._id ? "selected" : ""}
              onClick={() => setSelectedId(t._id)}
            >
              {t.name}
              <small>{t.season}</small>
            </button>
          ))}
        </div>
      </aside>
      <section className="workspace">
        {notice && <div className="toast" role="status">{notice}</div>}
        <nav className="workspace-breadcrumb" aria-label="Ubicación"><button className="link" onClick={() => setTab('events')}>Eventos</button><span>/</span><span>{selected.name}</span><span>/</span><span>{tab === 'theme' ? 'Marca y tema' : 'Configuración'}</span></nav>
        {createdLink && <section className="workspace-menu" aria-label="Enlace de la nueva transmisión">
          <strong>Enlace permanente de OBS · el mismo para todos tus eventos</strong>
          <input aria-label="Enlace OBS" readOnly value={createdLink} onFocus={event => event.target.select()} />
          <button className="outline" onClick={async () => { try { await navigator.clipboard.writeText(createdLink); say('Enlace copiado.'); } catch { say('Selecciona el enlace y cópialo manualmente.'); } }}>Copiar enlace</button>
          <button className="outline" onClick={() => setCreatedLink('')}>Ya lo guardé</button>
        </section>}
        <header>
          <div>
            <span className="eyebrow">
              {general ? "PREPARACIÓN DE LA TRANSMISIÓN" : "PREPARACIÓN DEL PARTIDO"}
            </span>
            <h1>{selected.name}</h1>
          </div>
          <div className="workspace-tools">
            <span className={`status ${apiOnline === false ? "status-offline" : ""}`} role="status">
              {apiOnline === false ? "Sin conexión" : snapshot ? "Estado recibido" : "Conectando…"}
            </span>
            <button className="outline mobile-menu-toggle" aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOpen(!menuOpen)}>Más</button>
          </div>
        </header>
        {menuOpen && <section id="workspace-menu" className="workspace-menu" aria-label={general ? "Transmisión y sesión" : "Torneo y sesión"}>
          <div className="mobile-workspace-links"><button className="outline" onClick={() => { setTab('teams'); setMenuOpen(false); }}>Equipos</button><button className="outline" onClick={() => { setTab('events'); setMenuOpen(false); }}>Eventos</button><button className="outline" onClick={() => { setTab('setup'); setMenuOpen(false); }}>Configurar evento</button><button className="outline" onClick={() => { setTab('sponsors'); setMenuOpen(false); }}>Auspiciantes</button></div><label htmlFor="mobile-tournament">{general ? "Transmisión activa" : "Torneo activo"}</label>
          <select id="mobile-tournament" value={selected._id} onChange={event => { setSelectedId(event.target.value); setMenuOpen(false); }}>
            {tournaments.map(t => <option key={t._id} value={t._id}>{t.name} {t.season}</option>)}
          </select>
          <p>Copiar el enlace de OBS mantiene la misma dirección. El enlace remoto tiene su propia configuración.</p>
          <button className="outline" onClick={copyUrl}>Copiar enlace fijo de OBS</button>
          <button className="outline" onClick={copyRemoteUrl}>Regenerar enlace remoto</button>
          <button className="outline" onClick={async () => { await api("/auth/logout", { method: "POST" }); setAdmin(null); }}>Cerrar sesión</button>
        </section>}
        {tab === "theme" ? (
          <ThemeManager key={selected._id} tournament={selected} onSaved={load} say={say} />
        ) : (
          <section className="event-configuration">
            <nav className="configuration-tabs" aria-label="Configuración del evento"><button aria-pressed={setupSection === 'sponsors'} className={setupSection === 'sponsors' ? '' : 'outline'} onClick={() => setSetupSection('sponsors')}>Auspiciantes del evento</button><button aria-pressed={setupSection === 'teams'} className={setupSection === 'teams' ? '' : 'outline'} onClick={() => setSetupSection('teams')}>Equipos del evento</button><button aria-pressed={setupSection === 'production'} className={setupSection === 'production' ? '' : 'outline'} onClick={() => setSetupSection('production')}>{general ? 'Gráficos del evento' : 'Equipos y partidos'}</button><button aria-pressed={setupSection === 'media'} className={setupSection === 'media' ? '' : 'outline'} onClick={() => setSetupSection('media')}>Archivos y capas</button><button aria-pressed={setupSection === 'replay'} className={setupSection === 'replay' ? '' : 'outline'} onClick={() => setSetupSection('replay')}>Repeticiones</button><button aria-pressed={setupSection === 'output'} className={setupSection === 'output' ? '' : 'outline'} onClick={() => setSetupSection('output')}>Salida OBS</button><button className="outline" onClick={() => setTab('theme')}>Marca y tema</button></nav>
            <section className="setup-grid">
            {setupSection === 'teams' ? <EventTeams key={selected._id} tournament={selected} teams={sponsorEventId === selected._id ? teams : []} api={api} onSaved={load} onOpenLibrary={() => setTab('teams')} /> : setupSection === 'output' ? <OutputSettings api={api} /> : setupSection === 'replay' ? <ReplayBranding key={selected._id} tournament={selected} api={api} /> : setupSection === 'media' ? <MediaStudio initiallyOpen key={selected._id} tournament={selected} snapshot={snapshot} api={api} preview={<ResponsivePreview snapshot={snapshot} className="preview-frame" />} onSnapshot={setSnapshot} /> : setupSection === 'sponsors' ? <EventSponsors key={selected._id} tournament={selected} sponsors={sponsorEventId === selected._id ? sponsors : []} api={api} onSaved={load} onOpenLibrary={() => setTab('sponsors')} /> : general ? <BroadcastEditor key={selected._id} tournament={selected} api={api} onSaved={load} onCreated={result => { setSelectedId(result.tournament._id); setCreatedLink(`${window.location.origin}${result.overlayUrl}`); }} /> : <>
            <Config title="Jugadores" onSubmit={(e) => create(e, "players")}>
              <select name="team" required>
                <option value="">Equipo</option>
                {teams.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input name="name" placeholder="Nombre completo" required />
              <input name="sportsName" placeholder="Nombre deportivo" />
              <input name="number" type="number" placeholder="Número" />
              <input name="position" placeholder="Posición" />
            </Config>
            <Records
              title="Jugadores registrados"
              items={players}
              text={(item) =>
                `${item.sportsName || item.fullName} · #${item.number ?? "—"}`
              }
            />
            <Config title="Partido" onSubmit={(e) => create(e, "matches")}>
              <select name="home" required>
                <option value="">Local</option>
                {teams.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select name="away" required>
                <option value="">Visitante</option>
                {teams.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input name="stadium" placeholder="Estadio" />
              <input name="round" placeholder="Jornada / fase" />
            </Config>
            <Records
              title="Agenda"
              items={matches}
              text={(item) =>
                `${item.homeTeam?.shortName} vs ${item.awayTeam?.shortName}`
              }
              action={(item) => (
                <button className="link" onClick={() => activate(item._id)}>
                  {selected.activeMatch?._id === item._id
                    ? "Activo"
                    : "Activar"}
                </button>
              )}
            />
            </>}
            </section>
            <details className="event-danger-zone"><summary>Eliminar este evento</summary><p>Se eliminarán los partidos e historial del evento. Tus equipos, jugadores, auspiciantes y archivos compartidos se conservan en sus bibliotecas.</p><button className="outline danger-link" onClick={() => { setDeleteOpen(true); setDeleteConfirmation(''); setDeleteError(''); }}>Eliminar {selected.name}</button></details>
          </section>
        )}
      </section>
      {deleteOpen && <div className="delete-event-backdrop"><section className="delete-event-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-event-title"><h2 id="delete-event-title">Eliminar {selected.name}</h2><p>Esta acción es irreversible. Se eliminaran los partidos e historial del evento. Tus equipos, jugadores, auspiciantes y archivos compartidos se conservan.</p><form onSubmit={event => { event.preventDefault(); deleteTournament(); }}><label>Escribe el nombre del evento para confirmar<input autoFocus value={deleteConfirmation} disabled={deleteBusy} onChange={event => setDeleteConfirmation(event.target.value)} autoComplete="off" /></label><p className="delete-event-name">{selected.name}</p>{deleteError && <p className="brand-error" role="alert">{deleteError}</p>}<div className="delete-event-actions"><button type="button" className="outline" disabled={deleteBusy} onClick={() => setDeleteOpen(false)}>Cancelar</button><button type="submit" className="danger" disabled={deleteBusy || deleteConfirmation.trim() !== selected.name}>{deleteBusy ? 'Eliminando…' : 'Eliminar definitivamente'}</button></div></form></section></div>}
    </main>
  );
}

function Config({ title, children, onSubmit, busy = false, error = '' }) {
  return (
    <section className="resource">
      <h2>{title}</h2>
      <form onSubmit={onSubmit}>
        <fieldset className="config-fields" disabled={busy}>{children}
        {error && <p className="brand-error" role="alert">{error}</p>}
        <button>{busy ? 'Guardando…' : 'Guardar'}</button></fieldset>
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
  const defaults = {
    primary: "#0B2E59",
    secondary: "#FFFFFF",
    accent: "#F2B705",
    text: "#FFFFFF",
    background: "#071727",
  };
  const [colors, setColors] = useState({ ...defaults, ...(tournament.colors || {}) });
  const [logo, setLogo] = useState(tournament.logo || null);
  const [logoFile, setLogoFile] = useState(null);
  const presets = [
    ["Nocturno", { primary: "#0B2E59", secondary: "#FFFFFF", accent: "#F2B705", text: "#FFFFFF", background: "#071727" }],
    ["Cancha", { primary: "#123D2A", secondary: "#FFFFFF", accent: "#E7C14A", text: "#FFFFFF", background: "#081C14" }],
    ["Clásico", { primary: "#24164E", secondary: "#FFFFFF", accent: "#E93E52", text: "#FFFFFF", background: "#130D29" }],
  ];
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
        <span>IDENTIDAD DE TRANSMISIÓN</span>
        <h2>Marca y tema del evento</h2>
        <p>Los colores y el logo se aplican a la fuente de OBS, a las pantallas y a todos los gráficos del torneo seleccionado.</p>
        {(!tournament.mode || tournament.mode === 'sports') && <a className="football-gallery-link" href="/football-preview.html" target="_blank" rel="noreferrer">Ver diseños de fútbol</a>}
      </div>
      <div className="theme-presets" aria-label="Temas rápidos">
        {presets.map(([name, value]) => (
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
          <span>ZONA SEGURA · 16:9</span>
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
