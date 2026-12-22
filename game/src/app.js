// BotArena UI: five screens, all driven live by the duel engine.
// Arena (play/pause/step) · Replay (seed + hash + why) · Leaderboard (round-robin)
// · Version comparison (changed orders) · Developer (bot interface, log JSON in/out).
import { runDuel } from './duel-engine.js';
import { BUILT_IN_BOTS, botById } from './bots.js';
import { runRoundRobinLeague, compareBotVersions } from './league-and-versions.js';
import { exportDuelLogJson, importDuelLogJson, BOT_INTERFACE_DOC } from './duel-log-io.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);

function botOptions(selected) {
  return BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}
function seatBots(log, leg) {
  const [a, b] = log.bots.map((x) => botById(x.id));
  return leg === 1 ? [a, b] : [b, a];
}
function flatRows(log) {
  return log.legs.flatMap((leg) => leg.rows);
}
function totalSoFar(log, pos) {
  // Duel totals counting every revealed order in both legs up to flat index pos.
  const totals = { [log.bots[0].id]: 0, [log.bots[1].id]: 0 };
  flatRows(log).slice(0, pos + 1).forEach((row) => {
    if (row.winnerId) totals[row.winnerId] += row.profit;
  });
  return totals;
}

/** One bot's card for the current order: bid, validity, capacity bar, leg score. */
function botCard(bot, seat, row, legScore) {
  const bid = row.bids[seat];
  const note = row.bidNotes[seat];
  const won = row.winnerSeat === seat;
  const cap = row.capacityAfter[seat];
  const noteHtml = won
    ? `<span class="win">★ WINS ORDER · +${row.profit} pts</span> (bid ${bid} − cost ${row.cost})`
    : bid === null ? 'passed — no bid submitted'
    : note === 'valid' && row.bids[0] === row.bids[1] ? 'valid bid — equal, Seat 1 priority wins'
    : note === 'valid' ? 'valid bid, but not the lowest'
    : `<span class="inv">invalid: ${esc(note)}</span>`;
  return `<div class="botcard${won ? ' winner' : ''}" style="border-top:6px solid ${bot.color}">
    <div class="seat">Seat ${seat + 1}${seat === 0 ? ' · tie priority' : ''}</div>
    <div class="name" style="color:${bot.color}">${esc(bot.name)}</div>
    <div class="tag">${esc(bot.tagline)}</div>
    <div class="bidbig">${bid === null ? 'PASS' : bid}<small> ${bid === null ? '' : 'pts bid'}</small></div>
    <div class="note">${noteHtml}</div>
    <div class="capbar"><div class="capfill" style="width:${(cap / 24) * 100}%;background:${bot.color}"></div></div>
    <div class="caprow"><span>capacity left <b>${cap} / 24</b></span><span>leg score <span class="score">${legScore}</span></span></div>
  </div>`;
}

/** The 30-order timeline for one leg; cells coloured by the winning bot. */
function timeline(log, leg, pos, screen) {
  const bots = seatBots(log, leg);
  const cells = log.legs[leg - 1].rows.map((row) => {
    const flat = (leg - 1) * 30 + row.orderIndex;
    const done = flat <= pos;
    const bg = done && row.winnerSeat >= 0 ? bots[row.winnerSeat].color + '44' : '';
    const mark = !done ? '·' : row.winnerSeat < 0 ? '—' : '+' + row.profit;
    return `<div class="cell${flat === pos ? ' cur' : ''}${done ? ' done' : ''}" data-jump="${screen}:${flat}"
      style="background:${bg}" title="Order ${row.orderIndex + 1}: ${row.size}u, ceiling ${row.ceiling}"><b>${row.orderIndex + 1}</b>${row.size}u/${row.ceiling}<br>${mark}</div>`;
  }).join('');
  return `<div class="leglabel">Leg ${leg} — Seat 1: ${esc(bots[0].name)} · Seat 2: ${esc(bots[1].name)}${leg === 2 ? ' · seats swapped, capacity reset to 24' : ''}</div>
    <div class="timeline">${cells}</div>`;
}

/** Shared duel stage: controls row is supplied by the screen, stage is identical. */
function duelStage(log, pos, screen) {
  const row = flatRows(log)[pos];
  const bots = seatBots(log, row.leg);
  const totals = totalSoFar(log, pos);
  const final = pos === 59;
  const verdict = final
    ? (log.result === 'draw' ? 'DUEL DRAWN' : esc(botById(log.result).name) + ' WINS THE DUEL')
    : 'duel total so far';
  return `
  <div class="duelgrid">
    ${botCard(bots[0], 0, row, row.scoreAfter[0])}
    <div class="vs">
      <div class="ord">Leg ${row.leg} · Order ${row.orderIndex + 1} / 30</div>
      <div class="size">${row.size} <small style="font-size:18px;color:var(--mut)">capacity units</small></div>
      <div class="ceil">ceiling ${row.ceiling} pts · cost ${row.cost}</div>
      <div class="why">${esc(row.why)}</div>
      <div class="ord">${verdict}</div>
      <div style="font-size:26px;font-weight:900"><span style="color:${botById(log.bots[0].id).color}">${esc(log.bots[0].name)} ${totals[log.bots[0].id]}</span>
        — <span style="color:${botById(log.bots[1].id).color}">${totals[log.bots[1].id]} ${esc(log.bots[1].name)}</span></div>
    </div>
    ${botCard(bots[1], 1, row, row.scoreAfter[1])}
  </div>
  ${timeline(log, 1, pos, screen)}
  ${timeline(log, 2, pos, screen)}`;
}

function transport(screen, pos, playing) {
  return `<div class="transport">
    <button class="btn" data-act="${screen}:start">⏮ Start</button>
    <button class="btn" data-act="${screen}:back">◀ Step back</button>
    <button class="btn primary" data-act="${screen}:play">${playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="btn" data-act="${screen}:fwd">Step forward ▶</button>
    <button class="btn" data-act="${screen}:end">End ⏭</button>
    <input type="range" min="0" max="59" value="${pos}" data-slider="${screen}" aria-label="order">
    <span class="pos">order ${pos + 1} of 60 (2 legs × 30)</span>
  </div>`;
}

// ---- Screen 1: Arena / live duel -------------------------------------------
const arena = {
  a: params.get('a') || 'taktik', b: params.get('b') || 'dichte',
  seed: params.get('seed') || 'ARENA-42',
  pos: Math.min(59, Math.max(0, Number(params.get('step') ?? 16))),
  playing: false, timer: null, log: null,
};
function renderArena() {
  arena.log = runDuel(botById(arena.a), botById(arena.b), arena.seed);
  $('#screen-arena').innerHTML = `
    <div class="controls">
      <label>Bot A (Seat 1, leg 1)<select id="arena-a">${botOptions(arena.a)}</select></label>
      <label>Bot B (Seat 1, leg 2)<select id="arena-b">${botOptions(arena.b)}</select></label>
      <label>Seed<input type="text" id="arena-seed" value="${esc(arena.seed)}" size="14"></label>
      <button class="btn primary" data-act="arena:run">Run duel</button>
      <button class="btn" data-act="arena:swap">⇄ Swap bots</button>
      <div class="seedhash"><small>seed</small><span class="seed">${esc(arena.log.seed)}</span>
        <small>duel-log hash</small><span class="hash">#${arena.log.hash}</span></div>
    </div>
    ${duelStage(arena.log, arena.pos, 'arena')}
    ${transport('arena', arena.pos, arena.playing)}`;
  $('#arena-a').addEventListener('change', (e) => { arena.a = e.target.value; arena.pos = 0; renderArena(); });
  $('#arena-b').addEventListener('change', (e) => { arena.b = e.target.value; arena.pos = 0; renderArena(); });
  $('#arena-seed').addEventListener('change', (e) => { arena.seed = e.target.value; arena.pos = 0; renderArena(); });
}

// ---- Screen 2: Replay -------------------------------------------------------
const replay = {
  a: 'taktik', b: 'dichte', seed: 'ARENA-42', pos: 34, playing: false, timer: null, log: null, imported: null,
};
function renderReplay() {
  replay.log = replay.imported ?? runDuel(botById(replay.a), botById(replay.b), replay.seed);
  const row = flatRows(replay.log)[replay.pos];
  $('#screen-replay').innerHTML = `
    <div class="bigseed">
      <div><small>Replay seed</small><span class="v" style="color:var(--gold)">${esc(replay.log.seed)}</span></div>
      <div><small>Duel-log hash</small><span class="v hash">#${replay.log.hash}</span></div>
      <div><small>Final</small><span class="v" style="font-size:34px">${replay.log.totals[replay.log.bots[0].id]} — ${replay.log.totals[replay.log.bots[1].id]}</span></div>
    </div>
    <div class="controls">
      <label>Bot A<select id="replay-a">${botOptions(replay.a)}</select></label>
      <label>Bot B<select id="replay-b">${botOptions(replay.b)}</select></label>
      <label>Open duel from seed<input type="text" id="replay-seed" value="${esc(replay.seed)}" size="14"></label>
      <button class="btn primary" data-act="replay:run">Open replay</button>
      <span class="pos" style="color:var(--mut);font-weight:700">Same seed + same bots always rebuild this exact log — hash proves it.</span>
    </div>
    ${duelStage(replay.log, replay.pos, 'replay')}
    ${transport('replay', replay.pos, replay.playing)}
    <div class="panel" style="margin-top:10px"><h3>Why order ${row.orderIndex + 1} (leg ${row.leg}) went the way it did</h3>
      <p class="lead" style="margin:0">${esc(row.why)}. Bids: Seat 1 ${row.bids[0] ?? 'PASS'} (${esc(row.bidNotes[0])}),
      Seat 2 ${row.bids[1] ?? 'PASS'} (${esc(row.bidNotes[1])}); size ${row.size}, ceiling ${row.ceiling}, cost ${row.cost}.
      ${row.winnerSeat >= 0 ? 'Winner spent ' + row.size + ' capacity and earned ' + row.profit + ' points.' : 'Nobody spent capacity or scored.'}</p></div>`;
  $('#replay-a').addEventListener('change', (e) => { replay.a = e.target.value; replay.imported = null; renderReplay(); });
  $('#replay-b').addEventListener('change', (e) => { replay.b = e.target.value; replay.imported = null; renderReplay(); });
  $('#replay-seed').addEventListener('change', (e) => { replay.seed = e.target.value; replay.imported = null; renderReplay(); });
}

// ---- Screen 3: Leaderboard --------------------------------------------------
function renderLeague() {
  const league = runRoundRobinLeague('LEAGUE-7');
  const rows = league.rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}">
    <td>${i + 1}</td><td><span class="dot" style="background:${r.color}"></span>${esc(r.name)}</td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${r.scoreFor} : ${r.scoreAgainst}</td>
    <td>${r.diff >= 0 ? '+' : ''}${r.diff}</td><td>${r.orderWins}</td></tr>`).join('');
  const fixtures = league.fixtures.map((f) => `<tr><td>${esc(botById(f.a).name)} vs ${esc(botById(f.b).name)}</td>
    <td style="font-family:Consolas,monospace;font-size:12.5px">${esc(f.seed)}</td>
    <td>${f.totals[f.a]} — ${f.totals[f.b]}</td>
    <td>${f.result === 'draw' ? 'draw' : esc(botById(f.result).name)}</td>
    <td style="font-family:Consolas,monospace;font-size:12.5px">#${f.hash}</td></tr>`).join('');
  $('#screen-league').innerHTML = `
    <h2>🏆 Round-robin leaderboard</h2>
    <p class="lead">All ${BUILT_IN_BOTS.length} built-in bots, every pair in <b>both seat orders</b> (A-vs-B and B-vs-A),
    each fixture a full two-leg duel on its own seed. League points: <b>3 win · 1 draw · 0 loss</b>.
    Recomputed live by the engine from base seed <b>LEAGUE-7</b> — never hard-coded.</p>
    <div class="panel"><table>
      <tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th><th>For : Against</th><th>Diff</th><th>Orders won</th></tr>
      ${rows}</table></div>
    <h3>All ${league.fixtures.length} fixtures (seed + log hash each — open any of them in Replay)</h3>
    <div class="panel scroll"><table>
      <tr><th>Fixture</th><th>Seed</th><th>Score</th><th>Winner</th><th>Hash</th></tr>${fixtures}</table></div>`;
}

// ---- Screen 4: Version comparison ------------------------------------------
function renderVersions() {
  const cmp = compareBotVersions('taktik', 'taktik-v2', ['sprint', 'marge', 'dichte'], ['CMP-11', 'CMP-23']);
  const diff = cmp.totalY - cmp.totalX;
  const summary = cmp.matchups.map((m) => `<tr>
    <td>${esc(m.opponent)}</td><td style="font-family:Consolas,monospace">${esc(m.seed)}</td>
    <td>${m.scoreX} <small style="color:var(--mut)">(opp ${m.oppVsX})</small></td>
    <td>${m.scoreY} <small style="color:var(--mut)">(opp ${m.oppVsY})</small></td>
    <td class="${m.scoreY - m.scoreX >= 0 ? 'pos' : 'neg'}">${m.scoreY - m.scoreX >= 0 ? '+' : ''}${m.scoreY - m.scoreX}</td>
    <td>${m.changed.length}</td>
    <td style="font-family:Consolas,monospace;font-size:12px">#${m.hashX} → #${m.hashY}</td></tr>`).join('');
  const changedRows = cmp.matchups.flatMap((m) => m.changed.slice(0, 14).map((c) => `<tr>
    <td>${esc(m.opponent)} · ${esc(m.seed)}</td><td>L${c.leg} #${c.order}</td><td>${c.size}u / ceil ${c.ceiling}</td>
    <td>${c.bidX ?? 'PASS'} → ${c.outcomeX}</td><td>${c.bidY ?? 'PASS'} → ${c.outcomeY}</td>
    <td class="${c.profitY - c.profitX >= 0 ? 'pos' : 'neg'}">${c.profitY - c.profitX >= 0 ? '+' : ''}${c.profitY - c.profitX}</td></tr>`)).join('');
  $('#screen-versions').innerHTML = `
    <h2>⇄ Taktik v1 vs Taktik v2 — same opponents, same seeds</h2>
    <p class="lead">Both versions face <b>Sprint, Marge and Dichte</b> on seeds <b>CMP-11</b> and <b>CMP-23</b>:
    identical order sequences, so every point of difference is the bot change itself.
    v2 prices capacity scarcity smoothly and charges big orders more per unit.</p>
    <div class="controls" style="margin-bottom:12px">
      <div class="panel" style="flex:1;text-align:center"><small style="color:var(--mut);font-weight:800">TAKTIK V1 TOTAL</small>
        <div style="font-size:46px;font-weight:900;color:#2ec5ff">${cmp.totalX}</div></div>
      <div class="panel" style="flex:1;text-align:center"><small style="color:var(--mut);font-weight:800">TAKTIK V2 TOTAL</small>
        <div style="font-size:46px;font-weight:900;color:#37e0a0">${cmp.totalY}</div></div>
      <div class="panel" style="flex:1;text-align:center"><small style="color:var(--mut);font-weight:800">DIFFERENCE</small>
        <div style="font-size:46px;font-weight:900" class="${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : ''}${diff}</div>
        <small style="color:var(--mut)">${cmp.changedOrders} orders changed</small></div>
    </div>
    <div class="panel"><table>
      <tr><th>Opponent</th><th>Seed</th><th>v1 score</th><th>v2 score</th><th>Δ</th><th>Changed orders</th><th>Log hash v1 → v2</th></tr>
      ${summary}</table></div>
    <h3>Orders where the result changed (first 14 per matchup, ${cmp.changedOrders} in all)</h3>
    <div class="panel scroll"><table>
      <tr><th>Matchup</th><th>Order</th><th>Size / ceiling</th><th>v1 bid → outcome</th><th>v2 bid → outcome</th><th>Δ pts</th></tr>
      ${changedRows}</table></div>`;
}

// ---- Screen 5: Developer ----------------------------------------------------
function renderDev() {
  const log = arena.log ?? runDuel(botById(arena.a), botById(arena.b), arena.seed);
  $('#screen-dev').innerHTML = `
    <h2>&lt;/&gt; Developer — write a bot, move duel logs as JSON</h2>
    <p class="lead">A bot is one JavaScript function of the visible state. It never sees the opponent's bid.
    Register it in <b>game/src/bots.js</b> and it joins the arena pickers and the league.</p>
    <div class="cols">
      <div><h3>Bot interface</h3><pre>${esc(BOT_INTERFACE_DOC)}</pre></div>
      <div>
        <h3>Export duel log (current arena duel, seed ${esc(log.seed)}, #${log.hash})</h3>
        <textarea id="dev-export" readonly>${esc(exportDuelLogJson(log))}</textarea>
        <div class="transport"><button class="btn" data-act="dev:copy">Copy JSON</button>
        <button class="btn" data-act="dev:download">Download .json</button>
        <span class="pos" id="dev-msg"></span></div>
        <h3>Import a duel log</h3>
        <textarea id="dev-import" placeholder="Paste a BotArena duel-log JSON here…"></textarea>
        <div class="transport"><button class="btn primary" data-act="dev:import">Import &amp; open in Replay</button></div>
        <h3>Determinism contract</h3>
        <p class="lead">Orders and each bot's <b>random()</b> stream derive only from the seed text.
        No <b>Math.random</b>, no clock, no network in duel logic — re-running a seed rebuilds the
        byte-identical log, and the short hash on Arena/Replay is its fingerprint.</p>
      </div>
    </div>`;
}

// ---- Wiring: tabs, transport, actions --------------------------------------
const screens = { arena, replay };
const renderers = { arena: renderArena, replay: renderReplay, league: renderLeague, versions: renderVersions, dev: renderDev };
function showScreen(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === 'screen-' + name));
  renderers[name]();
}
$('#tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-screen]');
  if (btn) showScreen(btn.dataset.screen);
});
function setPlaying(state, on, rerender) {
  state.playing = on;
  clearInterval(state.timer);
  if (on) {
    state.timer = setInterval(() => {
      if (state.pos >= 59) { setPlaying(state, false, rerender); rerender(); return; }
      state.pos += 1; rerender();
    }, 650);
  }
}
document.addEventListener('click', (e) => {
  const jump = e.target.closest('[data-jump]');
  if (jump) {
    const [screen, flat] = jump.dataset.jump.split(':');
    screens[screen].pos = Number(flat);
    renderers[screen]();
    return;
  }
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const [screen, act] = btn.dataset.act.split(':');
  if (screen === 'dev') {
    if (act === 'copy') { navigator.clipboard?.writeText($('#dev-export').value); $('#dev-msg').textContent = 'copied'; }
    if (act === 'download') {
      const blob = new Blob([$('#dev-export').value], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'botarena-duel-' + arena.seed + '.json'; a.click();
      URL.revokeObjectURL(a.href);
    }
    if (act === 'import') {
      try {
        const { log, hashOk, recomputed } = importDuelLogJson($('#dev-import').value);
        replay.imported = log; replay.pos = 0;
        showScreen('replay');
        if (!hashOk) alert('Imported, but hash mismatch: file says #' + log.hash + ', recomputed #' + recomputed);
      } catch (err) { alert('Import failed: ' + err.message); }
    }
    return;
  }
  const state = screens[screen];
  if (act === 'run') { state.pos = 0; }
  if (act === 'swap') { [arena.a, arena.b] = [arena.b, arena.a]; arena.pos = 0; }
  if (act === 'start') state.pos = 0;
  if (act === 'end') state.pos = 59;
  if (act === 'back') state.pos = Math.max(0, state.pos - 1);
  if (act === 'fwd') state.pos = Math.min(59, state.pos + 1);
  if (act === 'play') {
    if (!state.playing && state.pos >= 59) state.pos = 0;
    setPlaying(state, !state.playing, renderers[screen]);
  }
  renderers[screen]();
});
document.addEventListener('input', (e) => {
  const slider = e.target.closest('[data-slider]');
  if (!slider) return;
  const screen = slider.dataset.slider;
  screens[screen].pos = Number(slider.value);
  renderers[screen]();
});

showScreen(['arena', 'replay', 'league', 'versions', 'dev'].includes(params.get('screen')) ? params.get('screen') : 'arena');
