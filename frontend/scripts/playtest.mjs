import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const check = process.argv.includes('--check');
const count = Number(process.argv.find(arg => arg.startsWith('--players='))?.split('=')[1] ?? 2);
assert.ok(Number.isInteger(count) && count >= 2, 'Fes servir --players=N, amb un mínim de 2.');
const frontend = fileURLToPath(new URL('../', import.meta.url));
const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
const url = 'http://localhost:5173';
const executablePath = [process.env.BROWSER_PATH, '/opt/brave.com/brave/brave',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
].find(path => path && existsSync(path));
assert.ok(executablePath, 'Indica el navegador Chromium instal·lat amb BROWSER_PATH.');

const children = [], pages = [], errors = [];
const socketModules = new Map();
let browser, stop;
const stopped = new Promise(resolve => { stop = resolve; });
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

async function available(address) {
  try { return (await fetch(address, { signal: AbortSignal.timeout(1000) })).ok; }
  catch { return false; }
}

async function ensureServer(address, command, args, cwd) {
  if (await available(address)) return;
  console.log(`Arrencant ${address}`);
  const child = spawn(command, args, { cwd, stdio: 'inherit' });
  children.push(child);
  let failure;
  child.on('error', error => { failure = error; });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (failure) throw failure;
    if (child.exitCode !== null) throw new Error(`No s'ha pogut arrencar ${address}.`);
    if (await available(address)) return;
    await delay(200);
  }
  throw new Error(`Temps d'espera esgotat per a ${address}.`);
}

async function open(context, address = url) {
  const page = await context.newPage();
  pages.push(page);
  page.on('close', () => { if (!check && pages.every(candidate => candidate.isClosed())) stop(); });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  // Vite adds a version query during HMR; import the instance used by this page.
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/src/socket.ts') socketModules.set(page, request.url());
  });
  await page.goto(address);
  return page;
}

async function send(page, event = 'sync_room', data = {}) {
  const response = await page.evaluate(async ({ event, data, moduleUrl }) => {
    const { socket } = await import(moduleUrl);
    if (!socket.connected) throw new Error('El client no està connectat.');
    return socket.timeout(5000).emitWithAck(event, data);
  }, { event, data, moduleUrl: socketModules.get(page) });
  assert.equal(response.ok, true, response.error);
  return response.room;
}

async function verify(players) {
  let [host, guest] = players;
  await host.locator('button.dice').click();
  await host.waitForSelector('.board-tile.reachable');
  const before = (await send(host)).game_state;
  assert.equal(await host.locator('button.dice').getAttribute('aria-label'), `Die: ${before.die}. Tap to roll`);
  assert.equal(await host.locator('button.dice .pip').count(), before.die);
  console.log('PASS dau: es mostra el resultat confirmat pel servidor.');
  await host.reload();
  await host.waitForSelector('.board-tile.reachable');
  assert.deepEqual((await send(host)).game_state, before);
  console.log('PASS refresh: mateix jugador, posició, torn i tirada pendent.');

  const context = guest.context();
  await guest.close();
  guest = players[1] = await open(context);
  await guest.waitForSelector('svg.board');
  assert.deepEqual((await send(guest)).game_state, before);
  console.log('PASS tancar i reobrir: mateixa plaça i estat.');

  await guest.evaluate(async moduleUrl => { (await import(moduleUrl)).socket.disconnect(); }, socketModules.get(guest));
  await guest.waitForFunction(() => document.querySelector('.game-feedback strong')?.textContent === 'Reconnecting…');
  await guest.evaluate(async moduleUrl => { (await import(moduleUrl)).socket.connect(); }, socketModules.get(guest));
  await guest.waitForFunction(() => document.querySelector('.game-feedback strong')?.textContent.startsWith('Waiting for '));
  assert.deepEqual((await send(guest)).game_state, before);
  console.log('PASS desconnexió/reconnexió simulada: es conserva la partida.');

  const duplicate = await open(host.context());
  await duplicate.getByRole('button', { name: 'Continuar aquí', exact: true }).click();
  await duplicate.waitForSelector('.board-tile.reachable');
  await host.getByRole('button', { name: 'Continuar aquí', exact: true }).waitFor();
  assert.equal(await host.evaluate(async moduleUrl => (await import(moduleUrl)).socket.connected, socketModules.get(host)), false);
  assert.deepEqual((await send(duplicate)).game_state, before);
  host = players[0] = duplicate;
  console.log('PASS dues finestres: el control passa a la nova i l’antiga queda desconnectada.');

  await host.locator('.board-tile.reachable').first().dispatchEvent('click');
  await guest.locator('button.dice').click();
  await guest.waitForSelector('.board-tile.reachable');
  const guestId = (await send(guest)).game_state.current_player;
  await guest.evaluate(async moduleUrl => { (await import(moduleUrl)).socket.disconnect(); }, socketModules.get(guest));
  await host.getByRole('button', { name: 'Open game menu' }).click();
  await host.getByRole('button', { name: 'Remove Prova 2', exact: true }).waitFor();
  await host.getByRole('button', { name: 'Skip turn for Prova 2', exact: true }).click();
  const skipped = (await send(host)).game_state;
  assert.equal(skipped.die, null);
  assert.notEqual(skipped.current_player, guestId);
  await guest.evaluate(async moduleUrl => { (await import(moduleUrl)).socket.connect(); }, socketModules.get(guest));
  await guest.waitForFunction(() => document.querySelector('.game-feedback strong')?.textContent.startsWith('Waiting for '));
  assert.deepEqual((await send(guest)).game_state, skipped);
  await host.getByRole('button', { name: 'Close menu', exact: true }).click();
  console.log('PASS absents: l’amfitrió pot saltar una tirada pendent i el jugador recupera l’estat actual.');

  let state = (await send(host)).game_state;
  const neighbors = new Map(state.board.tiles.map(tile => [tile.id, []]));
  for (const edge of state.board.edges) {
    neighbors.get(edge.source).push(edge.target);
    neighbors.get(edge.target).push(edge.source);
  }
  const finish = state.board.tiles.find(tile => tile.type === 'finish').id;
  const distances = new Map([[finish, 0]]), queue = [finish];
  for (const tile of queue) for (const next of neighbors.get(tile)) if (!distances.has(next)) {
    distances.set(next, distances.get(tile) + 1);
    queue.push(next);
  }
  const controllers = new Map();
  for (const page of players) {
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('pixies.session')).player_id);
    controllers.set(id, page);
  }
  let turns = 2;
  while (!state.winner && turns < 1500) {
    const active = controllers.get(state.current_player);
    state = (await send(active, 'roll_dice')).game_state;
    if (state.die !== null) {
      const tile_id = state.valid_moves.toSorted((a, b) => distances.get(a) - distances.get(b))[0];
      state = (await send(active, 'move_piece', { tile_id })).game_state;
    }
    turns++;
  }
  assert.ok(state.winner, 'La partida ha de poder arribar a un guanyador.');
  for (const page of players) assert.deepEqual((await send(page)).game_state, state);
  assert.deepEqual(errors, []);
  console.log(`PASS partida completa: ${players.length} jugadors, ${turns} torns, guanyador i estat sincronitzat.`);
}

async function verifyLobby(players, code) {
  const [host, guest] = players;
  assert.deepEqual(Object.values((await send(host)).players), players.map((_, i) => `Prova ${i + 1}`));
  const invited = await open(await browser.newContext({ viewport: { width: 390, height: 844 } }), `${url}/?room=${code}`);
  assert.equal(await invited.locator('#code').inputValue(), code);
  assert.equal(await invited.getByRole('button', { name: 'Create room', exact: true }).count(), 0);
  await invited.locator('#nickname').fill('Invited');
  await invited.getByRole('button', { name: 'Join room', exact: true }).click();
  await invited.locator('.lobby code').waitFor();
  await invited.evaluate(async moduleUrl => { (await import(moduleUrl)).socket.disconnect(); }, socketModules.get(invited));
  const remove = host.getByRole('button', { name: 'Remove Invited', exact: true });
  await remove.waitFor();
  await guest.getByText('Disconnected', { exact: true }).waitFor();
  assert.equal(await guest.getByRole('button', { name: 'Remove Invited', exact: true }).count(), 0);
  await remove.click();
  await host.waitForFunction(count => document.querySelectorAll('.players li').length === count, players.length);
  assert.equal(Object.keys((await send(host)).players).length, players.length);
  await invited.close();
  console.log('PASS vestíbul: noms, invitació per enllaç i retirada d’absents només per l’amfitrió.');

  const before = await send(host);
  const backgrounds = new Set();
  let background = await host.locator('html').evaluate(element => getComputedStyle(element).backgroundColor);
  for (const name of ['dark', 'ocean', 'forest', 'retro', 'default']) {
    await host.getByLabel('Appearance on this device').selectOption(name);
    await host.waitForFunction(previous => getComputedStyle(document.documentElement).backgroundColor !== previous, background);
    background = await host.locator('html').evaluate(element => getComputedStyle(element).backgroundColor);
    backgrounds.add(background);
  }
  assert.equal(backgrounds.size, 5, 'Cada tema ha de canviar el fons.');
  assert.deepEqual(await send(host), before, 'L’aparença no ha de modificar la partida.');
  await host.getByLabel('Appearance on this device').selectOption('dark');
  await host.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(26, 26, 46)');
  assert.notEqual(await guest.locator('html').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(26, 26, 46)');
}

try {
  const python = join(backend, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  await ensureServer('http://localhost:8000', python,
    ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log'], backend);
  await ensureServer(url, process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', 'localhost', '--port', '5173', '--strictPort'], frontend);
  browser = await chromium.launch({ executablePath, headless: check, args: ['--no-sandbox'] });
  const players = [];
  let code;
  for (let i = 0; i < count; i++) {
    const context = await browser.newContext({ viewport: i === 0 ? { width: 1280, height: 900 } : { width: 390, height: 844 } });
    const page = await open(context);
    players.push(page);
    await page.waitForFunction(() => document.querySelector('.lobby [role="status"]')?.textContent === 'Connected');
    await page.locator('#nickname').fill(`Prova ${i + 1}`);
    if (i === 0) {
      await page.getByRole('button', { name: 'Create room', exact: true }).click();
      code = await page.locator('.lobby code').textContent();
    } else {
      await page.locator('#code').fill(code);
      await page.getByRole('button', { name: 'Join room', exact: true }).click();
    }
    await page.locator('.lobby code').waitFor();
  }
  if (check) await verifyLobby(players, code);
  await players[0].getByRole('button', { name: 'Start game', exact: true }).click();
  await Promise.all(players.map(page => page.waitForSelector('svg.board')));
  console.log(`Sala ${code}: ${count} jugadors preparats, amb sessions aïllades.`);
  if (check) {
    assert.equal(await players[0].locator('.game-header').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(22, 33, 62)');
    assert.equal(await players[0].locator('.board-tile.normal').first().evaluate(element => getComputedStyle(element).fill), 'rgb(26, 31, 54)');
    console.log('PASS temes: cinc aparences locals, aplicades al vestíbul i al tauler.');
    await verify(players);
  }
  else {
    console.log('Ja pots jugar, refrescar o provar les connexions. Ctrl+C o tanca el navegador per acabar.');
    await Promise.race([stopped, new Promise(resolve => browser.on('disconnected', resolve))]);
  }
} catch (error) {
  console.error(`FAIL: ${error.stack ?? error.message}`);
  process.exitCode = 1;
} finally {
  // Leave our test seats explicitly; disconnect alone deliberately preserves them.
  for (const page of pages) if (!page.isClosed()) await send(page, 'leave_room').catch(() => {});
  await browser?.close().catch(() => {});
  for (const child of children) child.kill('SIGTERM');
}
