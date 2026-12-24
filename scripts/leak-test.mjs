// Plays a whole game over WebSocket and MCP against a running server and checks every message (NFR-GAME-1).
// node scripts/leak-test.mjs [http://localhost:5173]
const base = process.argv[2] ?? 'http://localhost:5173';
const problems = [];
const bad = (m) => { if (!problems.includes(m)) problems.push(m); };
const post = async (p, b) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
let seq = Date.now();

function open(code, token, who) {
  const c = { who, frames: 0, view: null, errors: [], last: '', at: [] };
  c.ws = new WebSocket(`${base.replace('http', 'ws')}/api/rooms/${code}/ws`, ['cold-hands', token]);
  c.send = (m) => c.ws.send(JSON.stringify({ ...m, seq: seq++ }));
  c.ready = new Promise((ok) => (c.ok = ok));
  c.ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'error') return void c.errors.push(m.code);
    const v = m.view;
    c.frames++;
    c.at.push(Date.now());
    const { serverNow, version, ...rest } = v;
    const now = JSON.stringify(rest);
    if (now === c.last) bad(`${who}: a message without a visible change gives away that something happened`);
    if (c.view && version !== c.view.version + 1) bad(`${who}: version jumped from ${c.view.version} to ${version}`);
    if (v.phase !== 'over') {
      if (v.reveal || v.result) bad(`${who}: reveal before the end`);
      const outside = JSON.stringify({ ...rest, you: null });
      for (const word of ['zombie"', 'original', 'points', 'syringe', 'cureUntil', 'code":"' + 'x', 'seed', 'rng', 'botAt', 'infected']) if (outside.includes(word)) bad(`${who}: "${word}" outside "you"`);
      if (who.seat ? v.you?.seatId !== who.seat : v.you) bad(`${who}: wrong or unexpected "you"`);
      if (v.seats.some((s) => Object.keys(s).sort().join() !== 'id,kind,look,name,out,safe')) bad(`${who}: extra seat field`);
    }
    c.last = now;
    c.view = v;
    c.ok();
    c.on?.(v);
  };
  return c;
}

const room = await post('/api/rooms', { lang: 'en' });
if (!room.ok) throw new Error(JSON.stringify(room));
const seats = [];
for (const name of ['Ada', 'Ben', 'Cleo', 'Dan']) {
  const j = await post(`/api/rooms/${room.code}/join`, { name, look: 'f' });
  seats.push(open(room.code, j.token, Object.assign(new String(name), { seat: j.seatId })));
}
const host = open(room.code, room.hostToken, 'host');
const tv = open(room.code, (await post(`/api/rooms/${room.code}/watch`, { as: 'tv' })).token, 'tv');
const spectator = open(room.code, (await post(`/api/rooms/${room.code}/watch`, { as: 'spectator' })).token, 'spectator');
const all = [...seats, host, tv, spectator];
await Promise.all(all.map((c) => c.ready));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
for (let i = 0; i < 3; i++) host.send({ type: 'addBot' });
host.send({ type: 'minutes', minutes: 3 });
await wait(500);
// Not allowed: a player as host, a spectator as player.
seats[0].send({ type: 'start' });
spectator.send({ type: 'inject' });
await wait(300);
if (!seats[0].errors.includes('NOT_ALLOWED') || !spectator.errors.includes('NOT_ALLOWED')) bad('roles are not enforced');
host.send({ type: 'start' });
await wait(500);
console.log('started', tv.view.phase, tv.view.seats.length, 'seats, room', room.code);

for (let round = 1; round <= 3 && tv.view.phase !== 'over'; round++) {
  while (tv.view.phase === 'report' || tv.view.phase === 'lull') await wait(500);
  if (tv.view.phase === 'over') break;
  // Two seats touch by code, two by asking.
  const [a, b, c, d] = [seats[0], seats[round], ...seats.slice(1).filter((_, i) => i + 1 !== round)];
  const old = b.view.you.code;
  a.send({ type: 'scan', code: old });
  await wait(300);
  if (b.view.you.code === old) bad('the contact code did not change after a touch');
  c.send({ type: 'scan', code: old });
  c.send({ type: 'ask', to: String(d.who.seat) });
  await wait(300);
  if (!c.errors.includes('OLD_CODE')) bad('an old code still worked');
  // Watchers hear of the touch as "safe", and of a used antidote not at all.
  d.send({ type: 'answer', from: String(c.who.seat), yes: true });
  await wait(300);
  const before = tv.frames;
  for (const s of seats) s.send({ type: 'inject' });
  await wait(200);
  console.log(`round ${round}:`, seats.map((s) => `${s.who} ${s.view.you.zombie ? 'Z' : 'h'}${s.view.you.points} ${s.view.you.last?.what}`).join(', '), '| tv frames after antidotes', tv.frames - before);
  await wait(9000);
  host.send({ type: 'endRound' });
  await wait(1000);
  if (tv.view.phase !== 'lull') bad(`expected lull, got ${tv.view.phase}`);
  const reports = tv.view.reports.length;
  while (tv.view.phase === 'lull') await wait(500);
  if (tv.view.reports.length !== reports + 1) bad('no head count');
  console.log('head count', JSON.stringify(tv.view.reports.at(-1)), tv.view.phase);
}
if (tv.view.phase !== 'over' || !tv.view.reveal) bad('the game did not finish');
console.log('winners', tv.view.result?.winners.length, tv.view.result?.reason);
const exp = await post(`/api/rooms/${room.code}/export`, { token: room.hostToken });
if (!exp.ok || !exp.data.actions.length) bad('export failed');
host.send({ type: 'rematch' });
await wait(400);
if (tv.view.phase !== 'lobby' || tv.view.seats.length !== 7) bad('rematch did not return to the lobby');
host.send({ type: 'kick', seatId: String(seats[3].who.seat) });
await wait(400);
if (seats[3].ws.readyState === 1) bad('a removed player stays connected');

// The same view through MCP.
const mcp = async (name, args) => {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const j = await r.json();
  return JSON.parse(j.result.content[0].text);
};
const bot = await mcp('join_room', { roomCode: room.code, name: 'Agent' });
if (!bot.playerToken) bad('MCP join failed');
else {
  await mcp('start_game', { token: room.hostToken });
  const asked = await mcp('request_contact', { token: bot.playerToken, player: 'ada' });
  if (asked.waitingFor && asked.waitingFor !== 'Ada') bad('MCP request failed');
  console.log('mcp', asked.phase, asked.you?.waitingFor, '|', asked.next);
  if (asked.reveal) bad('MCP reveal before the end');
}
for (const c of all) c.ws.close();
console.log('frames', all.map((c) => `${c.who} ${c.frames}`).join(', '));
console.log(problems.length ? `PROBLEMS\n- ${problems.join('\n- ')}` : 'No leaks, no problems.');
process.exit(problems.length ? 1 : 0);
