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

async function focusedOn(page, playerId) {
  await page.waitForFunction(id => {
    const view = document.querySelector('.board-viewport').getBoundingClientRect();
    const piece = document.querySelector(`.player-piece[data-player="${id}"] circle:not(.piece-halo)`).getBoundingClientRect();
    return Math.abs(piece.x + piece.width / 2 - (view.x + view.width / 2)) < 16 &&
      Math.abs(piece.y + piece.height / 2 - (view.y + view.height * 0.45)) < 3;
  }, playerId);
}

async function pan(page, dx, dy) {
  const view = await page.locator('.board-viewport').boundingBox();
  const x = view.x + view.width * 0.65, y = view.y + view.height * 0.6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

async function verifyBoardGestures(page) {
  const before = (await send(page)).game_state;
  const ownId = await page.evaluate(() => JSON.parse(localStorage.getItem('pixies.session')).player_id);
  const camera = page.locator('.board-camera');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const zoomed = await camera.getAttribute('style');
  await pan(page, 80, -90);
  assert.notEqual(await camera.getAttribute('style'), zoomed, 'Arrossegar ha de moure la càmera.');

  const view = await page.locator('.board-viewport').boundingBox();
  const x = view.x + view.width * 0.75, y = view.y + view.height * 0.7;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  const during = await camera.getAttribute('style');
  await focusedOn(page, ownId);
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.board-camera')).transform).a === 1);
  assert.notEqual(await camera.getAttribute('style'), during, 'El doble toc ha de centrar amb una transició.');

  const cdp = await page.context().newCDPSession(page);
  // Real touch input starts with implicit capture on the SVG tile, unlike mouse input.
  for (const direction of [1, -1]) {
    const tile = await page.locator('.board-tile.own-start').boundingBox();
    const start = { id: 1, x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 };
    assert.ok(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.board-tile'), start),
      'El gest tàctil ha de començar sobre una casella SVG.');
    const position = () => camera.evaluate(element => {
      const matrix = new DOMMatrix(getComputedStyle(element).transform);
      return { x: matrix.e, y: matrix.f };
    });
    const initial = await position();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    for (let step = 1; step <= 12; step++) {
      const dx = direction * -6 * step, dy = direction * 12 * step;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
        touchPoints: [{ ...start, x: start.x + dx, y: start.y + dy }] });
      await page.waitForFunction(({ x, y }) => {
        const matrix = new DOMMatrix(getComputedStyle(document.querySelector('.board-camera')).transform);
        return Math.abs(matrix.e - x) < 2 && Math.abs(matrix.f - y) < 2;
      }, { x: initial.x + dx, y: initial.y + dy }, { timeout: 1500 });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const released = await position();
    await delay(100);
    assert.deepEqual(await position(), released, 'Aixecar el dit ha de conservar la vista.');
  }
  const touch = (id, offset) => ({ id, x: view.x + view.width / 2 + offset, y });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(1, -40), touch(2, 40)] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(1, -70), touch(2, 70)] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.board-camera')).transform).a > 1.2);
  const pinched = await camera.getAttribute('style');
  await delay(350);
  assert.equal(await camera.getAttribute('style'), pinched, 'La pinça no ha de comptar com a doble toc.');
  await cdp.detach();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'My piece', exact: true }).click();
  await focusedOn(page, ownId);
  assert.equal(await page.locator('.player-piece').first().evaluate(element => getComputedStyle(element).transitionDuration), '0s');
  const still = await camera.getAttribute('style');
  await delay(100);
  assert.equal(await camera.getAttribute('style'), still, 'Moviment reduït ha de centrar sense animació.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.deepEqual((await send(page)).game_state, before, 'Els gestos no han de modificar la partida.');
  console.log('PASS vista mòbil: arrossegament tàctil continu en tots dos sentits, ratolí, doble toc, pinça, transició i moviment reduït.');
}

async function verifyDoubleTapOnMove(page) {
  const before = (await send(page)).game_state;
  const tile = page.locator('.board-tile.reachable').first();
  const view = await page.locator('.board-viewport').boundingBox();
  const box = await tile.boundingBox();
  await pan(page, view.x + view.width / 2 - (box.x + box.width / 2),
    view.y + view.height / 2 - (box.y + box.height / 2));
  const centered = await tile.boundingBox();
  await page.touchscreen.tap(centered.x + centered.width / 2, centered.y + centered.height / 2);
  await page.touchscreen.tap(centered.x + centered.width / 2, centered.y + centered.height / 2);
  const ownId = before.current_player;
  await focusedOn(page, ownId);
  await delay(350);
  assert.deepEqual((await send(page)).game_state, before, 'El doble toc sobre una casella vàlida no ha d’enviar un moviment.');
  console.log('PASS doble toc sobre un destí: centra la fitxa i conserva la tirada pendent.');
}

async function movesVisible(page) {
  await page.waitForFunction(() => {
    const view = document.querySelector('.board-viewport').getBoundingClientRect();
    const options = [...document.querySelectorAll('.board-tile.reachable')];
    const piece = document.querySelector('.own-piece circle:not(.piece-halo)');
    return options.length && piece && [...options, piece].every(element => {
      const box = element.getBoundingClientRect();
      return box.left >= view.left + 10 && box.right <= view.right - 10 &&
        box.top >= view.top + 54 && box.bottom <= view.bottom - 54;
    });
  });
}

async function verifyMoveFraming(page) {
  const ownId = await page.evaluate(() => JSON.parse(localStorage.getItem('pixies.session')).player_id);
  await page.setViewportSize({ width: 320, height: 568 });
  await focusedOn(page, ownId);
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const scale = () => page.locator('.board-camera').evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
  const zoomed = await scale();
  await page.locator('button.dice').click();
  await page.waitForSelector('.board-tile.reachable');
  await movesVisible(page);
  assert.ok(await scale() < zoomed, 'La tirada ha de reduir el zoom si els destins no hi caben.');
  const before = (await send(page)).game_state;
  await page.setViewportSize({ width: 320, height: 420 });
  await movesVisible(page);
  const fitted = await scale();
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  assert.ok(await scale() <= fitted, 'Desampliar després d’enquadrar no ha d’augmentar el zoom.');
  await page.setViewportSize({ width: 390, height: 844 });
  await movesVisible(page);
  await page.reload();
  await page.waitForSelector('.board-tile.reachable');
  await movesVisible(page);
  assert.deepEqual((await send(page)).game_state, before, 'Enquadrar, redimensionar i refrescar han de conservar la tirada.');
  console.log('PASS opcions de moviment: fitxa i tots els destins visibles amb zoom previ, pantalla petita, canvi de mida i refresh.');
}

async function verifyCaptureNotice(players, state) {
  const event = state.last_event;
  const selector = `.game-notice[data-event-id="${event.id}"]`;
  for (const page of players) {
    const notice = page.locator(selector);
    await notice.waitFor();
    assert.match(await notice.locator('h2').textContent(), /captura/);
    assert.ok((await notice.locator('h2').textContent()).includes(state.players[event.player_id]));
    assert.match(await notice.locator('p').textContent(), /torna.* a la sortida/);
  }
  const guest = players[1], notice = guest.locator(selector);
  await delay(200);
  if (process.env.PLAYTEST_SCREENSHOT) await guest.screenshot({ path: process.env.PLAYTEST_SCREENSHOT });
  const started = await notice.evaluate(element => element.getAnimations()[0].startTime);
  await send(guest);
  assert.equal(await notice.evaluate(element => element.getAnimations()[0].startTime), started,
    'Un snapshot repetit no ha de reiniciar l’avís.');
  await guest.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await notice.evaluate(element => getComputedStyle(element).animationName), 'none');
  await notice.getByRole('button', { name: 'Tanca l’avís' }).click();
  await send(guest);
  assert.equal(await guest.locator(selector).count(), 0, 'Un avís tancat no s’ha de repetir.');
  await guest.reload();
  await guest.waitForSelector('svg.board');
  assert.equal(await guest.locator('.game-notice').count(), 0, 'Refrescar no ha de reproduir captures antigues.');
  await guest.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('PASS avís de captura compartit: noms, retorn a la sortida, moviment reduït, tancament i cap duplicat en sincronitzar o refrescar.');
}

async function verify(players) {
  let [host, guest] = players;
  const appearanceState = await send(guest);
  await guest.getByRole('button', { name: 'Open game menu' }).click();
  for (const theme of ['midnight', 'minimal', 'atlas', 'midnight']) {
    await guest.getByLabel('Appearance on this device').selectOption(theme);
    await guest.waitForFunction(name => document.documentElement.dataset.theme === name, theme);
    const border = await guest.locator('.dice').evaluate(element => getComputedStyle(element).borderTopLeftRadius);
    assert.equal(border, theme === 'atlas' ? '21px' : '2px');
    const map = await guest.locator('.board-viewport').evaluate(element => getComputedStyle(element).backgroundImage);
    assert.equal(map === 'none', theme === 'minimal', 'Canviar de tema ha de retirar les textures del tema anterior.');
    assert.equal(await guest.locator('.atlas-world').count(), theme === 'atlas' ? 1 : 0,
      'El paisatge de cada partida només es dibuixa quan el seu tema està actiu.');
    assert.equal(await guest.locator('.midnight-world').count(), theme === 'midnight' ? 1 : 0);
  }
  await guest.getByRole('button', { name: 'Close menu', exact: true }).click();
  assert.deepEqual(await send(guest), appearanceState, 'Canviar d’estètica no ha de modificar la sala ni la partida.');
  await guest.reload();
  await guest.waitForSelector('svg.board');
  assert.equal(await guest.locator('html').getAttribute('data-theme'), 'midnight');
  assert.equal(await host.locator('html').getAttribute('data-theme'), 'dark');
  assert.deepEqual((await send(guest)).game_state, appearanceState.game_state, 'Refrescar ha de conservar la partida i l’aparença.');
  console.log('PASS estètiques: canvi dins la partida, cap textura residual, preferència desada i estat compartit intacte.');
  await verifyBoardGestures(guest);
  await host.locator('button.dice').click();
  await host.waitForSelector('.board-tile.reachable');
  const before = (await send(host)).game_state;
  await focusedOn(guest, before.current_player);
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

  await host.locator('.board-tile.reachable').first().click();
  await guest.waitForFunction(() => !document.querySelector('button.dice').disabled);
  await delay(700);
  await focusedOn(guest, before.current_player);
  const guestId = (await send(guest)).game_state.current_player;
  await focusedOn(guest, guestId);
  console.log('PASS seguiment: es veu el destí del rival abans de centrar el torn següent.');
  await verifyMoveFraming(guest);
  await verifyDoubleTapOnMove(guest);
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
  let turns = 2, checkedCapture = false;
  while (!state.winner && turns < 1500) {
    const active = controllers.get(state.current_player);
    state = (await send(active, 'roll_dice')).game_state;
    if (state.die !== null) {
      const occupied = Object.entries(state.positions).filter(([id]) => id !== state.current_player).map(([, tile]) => tile);
      const tile_id = (!checkedCapture && state.valid_moves.find(tile => occupied.includes(tile))) ||
        state.valid_moves.toSorted((a, b) => distances.get(a) - distances.get(b))[0];
      const previousEventId = state.last_event?.id;
      state = (await send(active, 'move_piece', { tile_id })).game_state;
      if (!checkedCapture && state.last_event?.kind === 'capture' && state.last_event.id !== previousEventId) {
        await verifyCaptureNotice(players, state);
        checkedCapture = true;
      }
    }
    turns++;
  }
  assert.ok(state.winner, 'La partida ha de poder arribar a un guanyador.');
  for (const page of players) {
    assert.deepEqual((await send(page)).game_state, state);
    await page.locator('.notice-victory').waitFor();
    assert.ok((await page.locator('.notice-victory h2').textContent()).includes(state.players[state.winner]));
  }
  console.log('PASS victòria: avís prioritari compartit amb el nom de qui guanya.');
  assert.deepEqual(errors, []);
  console.log(`PASS partida completa: ${players.length} jugadors, ${turns} torns, guanyador i estat sincronitzat.`);
}

async function verifyLobby(players, code) {
  const [host, guest] = players;
  assert.equal(await host.getByLabel('Joc', { exact: true }).locator('option').count(), 3);
  assert.equal(await host.getByLabel('Joc', { exact: true }).inputValue(), 'party');
  assert.equal(await guest.getByLabel('Joc', { exact: true }).count(), 0);
  await host.getByLabel('Joc', { exact: true }).selectOption('classic');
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
  await host.getByLabel('Appearance on this device').selectOption('atlas');
  await host.getByRole('button', { name: 'Fes un senyal al far', exact: true }).click();
  assert.equal(await host.getByRole('button', { name: 'El far t’ha vist!', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await host.locator('.atlas-landscape.is-lit').count(), 1);
  assert.deepEqual(await send(host), before, 'Les descobertes de la il·lustració no han d’afectar la sala.');
  await host.getByLabel('Appearance on this device').selectOption('midnight');
  await host.getByRole('button', { name: 'Encén la llanterna', exact: true }).click();
  assert.equal(await host.getByRole('button', { name: 'Hi ha algú a la finestra', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await host.locator('.midnight-mansion.is-lit').count(), 1);
  assert.deepEqual(await send(host), before, 'La llanterna del tema de terror no ha d’afectar la sala.');
  const backgrounds = new Set();
  let background = await host.locator('html').evaluate(element => getComputedStyle(element).backgroundColor);
  const appearances = await host.getByLabel('Appearance on this device').locator('option').evaluateAll(options => options.map(option => option.value));
  assert.ok(appearances.includes('minimal') && appearances.includes('atlas') && appearances.includes('midnight'), 'Els packs nous han d’aparèixer automàticament.');
  for (const name of ['dark', 'ocean', 'forest', 'retro', 'atlas', 'midnight', 'minimal', 'default']) {
    await host.getByLabel('Appearance on this device').selectOption(name);
    await host.waitForFunction(previous => getComputedStyle(document.documentElement).backgroundColor !== previous, background);
    background = await host.locator('html').evaluate(element => getComputedStyle(element).backgroundColor);
    backgrounds.add(background);
  }
  assert.equal(backgrounds.size, 8, 'Cada tema ha de canviar el fons.');
  assert.equal(await host.locator('.lobby').evaluate(element => getComputedStyle(element).borderRadius), '12px');
  assert.equal(await host.locator('html').evaluate(element => getComputedStyle(element).backgroundImage), 'none');
  assert.equal(await host.locator('.midnight-cover').count(), 0);
  assert.deepEqual(await send(host), before, 'L’aparença no ha de modificar la partida.');
  await host.getByLabel('Appearance on this device').selectOption('dark');
  await host.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(26, 26, 46)');
  assert.notEqual(await guest.locator('html').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(26, 26, 46)');
}

async function verifyChallengeCards() {
  const players = [];
  let code;
  for (let i = 0; i < 2; i++) {
    const page = await open(await browser.newContext({ hasTouch: true, viewport: { width: i ? 390 : 320, height: i ? 844 : 568 } }));
    players.push(page);
    await page.getByLabel('Appearance on this device').selectOption('midnight');
    await page.locator('#nickname').fill(`Cartes ${i + 1}`);
    if (!i) {
      await page.getByRole('button', { name: 'Create room', exact: true }).click();
      code = await page.locator('.lobby code').textContent();
    } else {
      await page.locator('#code').fill(code);
      await page.getByRole('button', { name: 'Join room', exact: true }).click();
    }
    await page.locator('.lobby code').waitFor();
  }
  const text = 'Imagina que el grup acaba de descobrir una illa que no surt a cap mapa. Inventa’n el nom, explica qui hi viu i representa amb mímica el costum més sorprenent dels seus habitants. Tothom ha d’endevinar què estàs fent.';
  const definition = { length: 6, encounter_frequency: 0.9, allow_backward: true,
    challenge_categories: [{ id: 'imagina', name: 'Una illa per inventar', color: '#8553b8', shape: 'star',
      description: 'La persona que ha caigut a la casella tria algú per compartir aquesta petita aventura. La resta del grup observa i participa quan arriba el moment d’endevinar la història.' }],
    challenges: Array.from({ length: 20 }, () => ({ category: 'imagina', text, skip_penalty: { type: 'skip_turn' } })) };
  let state = (await send(players[0], 'start_game', { definition })).game_state;
  await Promise.all(players.map(page => page.waitForSelector('svg.board')));
  const controllers = new Map();
  for (const page of players) controllers.set(await page.evaluate(() => JSON.parse(localStorage.getItem('pixies.session')).player_id), page);
  const distances = new Map(state.board.tiles.filter(tile => tile.challenge).map(tile => [tile.id, 0]));
  const queue = [...distances.keys()], neighbors = new Map(state.board.tiles.map(tile => [tile.id, []]));
  for (const edge of state.board.edges) {
    neighbors.get(edge.source).push(edge.target); neighbors.get(edge.target).push(edge.source);
  }
  for (const tile of queue) for (const next of neighbors.get(tile)) if (!distances.has(next)) {
    distances.set(next, distances.get(tile) + 1); queue.push(next);
  }
  async function drawCard() {
    for (let turn = 0; turn < 80 && !state.pending_challenge && !state.winner; turn++) {
      const page = controllers.get(state.current_player);
      state = (await send(page, 'roll_dice')).game_state;
      if (state.die !== null) state = (await send(page, 'move_piece', {
        tile_id: state.valid_moves.toSorted((a, b) => distances.get(a) - distances.get(b))[0],
      })).game_state;
    }
    assert.ok(state.pending_challenge, 'La partida ha d’arribar a una casella de repte.');
    await Promise.all(players.map(page => page.locator('.challenge-card').waitFor()));
    return controllers.get(state.pending_challenge.player_id);
  }
  const active = await drawCard(), spectator = players.find(page => page !== active);
  const challengeId = state.pending_challenge.id;
  await delay(900);
  if (process.env.PLAYTEST_CARD_SCREENSHOT) await active.screenshot({ path: process.env.PLAYTEST_CARD_SCREENSHOT });
  assert.equal(await spectator.getByRole('button', { name: 'Fet', exact: true }).count(), 0);
  assert.equal(await spectator.getByRole('button', { name: 'Passo', exact: true }).count(), 0);
  assert.ok((await active.locator('.challenge-penalty').textContent()).includes('perds el pròxim torn'));
  assert.equal(await active.locator('.game-controls .challenge-card').count(), 0);
  const animation = await active.locator('.challenge-card').evaluate(element => element.getAnimations()[0].startTime);
  await send(active);
  assert.equal(await active.locator('.challenge-card').evaluate(element => element.getAnimations()[0].startTime), animation,
    'Sincronitzar no ha de tornar a repartir la mateixa carta.');
  await active.reload();
  await active.locator('.challenge-card').waitFor();
  assert.equal(await active.locator('.challenge-card').getAttribute('data-challenge-id'), challengeId);
  await active.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await active.locator('.challenge-card').evaluate(element => getComputedStyle(element).animationName), 'none');
  await active.setViewportSize({ width: 320, height: 420 });
  const button = await active.getByRole('button', { name: 'Fet', exact: true }).boundingBox();
  assert.ok(button.y >= 0 && button.y + button.height <= 420, 'Els botons de la carta han de cabre en una pantalla petita.');
  const penalty = await active.locator('.challenge-penalty').boundingBox();
  assert.ok(penalty.y >= 0 && penalty.y + penalty.height < button.y, 'La penalització ha de ser visible abans de poder passar, sense desplaçar el text.');
  const content = await active.locator('.challenge-card-content').boundingBox();
  const cdp = await active.context().newCDPSession(active);
  const point = { id: 1, x: content.x + content.width / 2, y: content.y + content.height - 10 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  for (let step = 1; step <= 8; step++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
    touchPoints: [{ ...point, y: point.y - Math.min(100, content.height - 20) * step / 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await active.waitForFunction(() => document.querySelector('.challenge-card-content').scrollTop > 0);
  await cdp.detach();
  await active.getByRole('button', { name: 'Open game menu', exact: true }).click();
  await active.getByLabel('Appearance on this device').selectOption('minimal');
  assert.equal(await active.locator('.atlas-card-art').count(), 0);
  assert.equal(await active.locator('.midnight-card-art').count(), 0);
  await active.getByLabel('Appearance on this device').selectOption('atlas');
  assert.equal(await active.locator('.midnight-card-art').count(), 0);
  await active.getByLabel('Appearance on this device').selectOption('midnight');
  assert.equal(await active.locator('.midnight-card-art').count(), 1);
  await active.getByRole('button', { name: 'Close menu', exact: true }).click();
  assert.equal((await send(active)).game_state.pending_challenge.id, challengeId);
  await active.getByRole('button', { name: 'Fet', exact: true }).click();
  await Promise.all(players.map(page => page.waitForFunction(() => !document.querySelector('.challenge-card'))));
  state = (await send(active)).game_state;
  assert.deepEqual(state.skipped_turns, []);
  const skipping = await drawCard(), skippingId = state.pending_challenge.player_id;
  await skipping.getByRole('button', { name: 'Passo', exact: true }).click();
  await Promise.all(players.map(page => page.waitForFunction(() => !document.querySelector('.challenge-card'))));
  state = (await send(skipping)).game_state;
  assert.ok(state.skipped_turns.includes(skippingId), 'Passo ha d’aplicar la penalització anunciada.');
  for (const page of players) await send(page, 'leave_room');
  console.log('PASS cartes: repte compartit al centre, permisos, animació estable, refresh, scroll tàctil, temes, moviment reduït, Fet i Passo.');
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
    const context = await browser.newContext({ hasTouch: i !== 0, viewport: i === 0 ? { width: 1280, height: 900 } : { width: 390, height: 844 } });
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
    console.log('PASS temes: vuit aparences locals, aplicades al vestíbul i al tauler.');
    await verify(players);
    await verifyChallengeCards();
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
