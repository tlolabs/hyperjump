import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { Game, type GameAction } from '../src/game.ts';

const FRAME = 1 / 60;
const FORWARD = new Vector3(0, 0, -1);
const centeredRandom = () => 0.5;

function advance(game: Game, seconds: number, aim = FORWARD): void {
  for (let frame = 0; frame < Math.ceil(seconds / FRAME); frame += 1) {
    game.tick(FRAME, aim);
  }
}

function advanceUntil(
  game: Game,
  condition: () => boolean,
  timeout: number,
  description: string,
  playFrame?: () => void,
): void {
  for (let frame = 0; frame < timeout / FRAME && !condition(); frame += 1) {
    playFrame?.();
    game.tick(FRAME, FORWARD);
  }
  assert.ok(condition(), description);
}

function actAt(game: Game, action: GameAction, target: Vector3): void {
  game.act(action, target.clone().normalize());
}

function collectCenteredPickup(game: Game, kind: 'missile' | 'bubble' | 'shield'): void {
  const pickup = { id: -1, kind, position: new Vector3(0, 0, -20), radius: 2.2, ttl: 18 };
  game.powerups.push(pickup);
  actAt(game, 'primary', pickup.position);
  assert.ok(!game.powerups.includes(pickup));
}

test('plays from assault through Overmind victory and restarts a clean run', () => {
  const game = new Game(centeredRandom);
  assert.equal(game.stage, 'assault');
  assert.equal(game.planetVisible, false);
  assert.equal(game.kills, 0);

  const fireOnThreat = () => {
    const target = game.enemies.find((enemy) => enemy.kind === 'boss') ?? game.enemies[0];
    if (target || game.latchedMouths.length > 0) {
      actAt(game, 'primary', target?.position ?? FORWARD);
    }
  };
  advanceUntil(game, () => game.stage === 'approach', 25, 'Planetfall starts after clearing the front', fireOnThreat);
  assert.equal(game.kills, game.assaultTarget);
  assert.equal(game.planetVisible, true);
  assert.ok(game.planetPosition.y < 0 && game.planetPosition.z < 0, 'The planet approaches from below and ahead');
  assert.match(game.nav, /^DOWN/);
  game.tick(FRAME, game.planetPosition.clone().normalize());
  assert.match(game.nav, /^LOCKED/);
  const startingDistance = game.planetDistance;
  advance(game, 1);
  assert.ok(game.planetDistance < startingDistance);
  assert.ok(game.progress > 0);
  advanceUntil(game, () => game.stage === 'boss', 8, 'Planetfall spawns the Overmind', fireOnThreat);
  assert.equal(game.bossHealth, 38);
  assert.ok(game.drainSounds().includes('boss'));

  for (let remaining = 2; remaining >= 0; remaining -= 1) {
    game.act('bomb', FORWARD);
    assert.equal(game.bombs, remaining);
    assert.equal(game.bossHealth, 38 - (3 - remaining) * 8);
  }
  game.act('bomb', FORWARD);
  assert.equal(game.bossHealth, 14, 'A fourth bomb is unavailable');
  advanceUntil(game, () => game.stage === 'victory', 8, 'Aimed cannon fire defeats the Overmind', fireOnThreat);
  assert.ok(game.score >= game.assaultTarget + 25);
  assert.equal(game.bossHealth, null);
  assert.equal(game.progress, 1);
  const finalScore = game.score;
  advance(game, 6);
  assert.equal(game.stage, 'victory');
  assert.equal(game.score, finalScore);

  game.restart();
  assert.equal(game.stage, 'assault');
  assert.equal(game.health, game.maxHealth);
  assert.equal(game.score, 0);
  assert.equal(game.bombs, 3);
  assert.equal(game.missiles, 0);
  assert.equal(game.bubbleAmmo, 0);
  assert.equal(game.shieldEnergy, 100);
  assert.equal(game.planetVisible, false);
  for (const entities of [game.enemies, game.projectiles, game.powerups, game.latchedMouths, game.bursts]) {
    assert.equal(entities.length, 0);
  }
  advanceUntil(game, () => game.enemies.length > 0, 2, 'Enemy spawns resume after restart');
});

test('aiming uses right/up/forward world axes and firing respects cooldown', () => {
  const game = new Game(() => 0.99);
  advanceUntil(game, () => game.enemies.length === 1, 2, 'An alien enters the front');
  const incoming = game.enemies[0]!;
  assert.ok(incoming.position.x > 0 && incoming.position.y > 0 && incoming.position.z < 0);

  actAt(game, 'primary', new Vector3(-incoming.position.x, -incoming.position.y, incoming.position.z));
  assert.equal(game.score, 0);
  assert.ok(game.drainSounds().includes('laser'));
  actAt(game, 'primary', incoming.position);
  assert.equal(game.score, 0, 'An immediate second shot cannot bypass cooldown');
  assert.deepEqual(game.drainSounds(), []);

  advance(game, 0.16);
  actAt(game, 'primary', incoming.position);
  assert.equal(game.score, 1);
  assert.ok(!game.enemies.includes(incoming));
});

test('power bubbles supply ammo for homing missiles and bubble projectiles', () => {
  const game = new Game(centeredRandom);
  game.act('missile', FORWARD);
  game.act('bubble', FORWARD);
  assert.equal(game.projectiles.length, 0);

  collectCenteredPickup(game, 'missile');
  assert.equal(game.missiles, 4);
  advance(game, 0.16);
  collectCenteredPickup(game, 'bubble');
  assert.equal(game.bubbleAmmo, 10);
  advanceUntil(game, () => game.enemies.length > 0, 2, 'A scout arrives to track');
  game.act('missile', new Vector3(0.6, 0, -0.8));
  assert.equal(game.missiles, 3);
  const missile = game.projectiles.find((projectile) => projectile.kind === 'missile');
  assert.ok(missile);
  const initialVelocityX = missile.velocity.x;
  advance(game, 0.2);
  assert.ok(missile.velocity.x < initialVelocityX, 'The missile turns toward the scout');
  advanceUntil(game, () => game.score === 1, 4, 'The missile hits the scout');

  advanceUntil(game, () => game.enemies.length > 0, 2, 'Another scout arrives');
  actAt(game, 'bubble', game.enemies[0]!.position);
  assert.equal(game.bubbleAmmo, 9);
  assert.ok(game.projectiles.some((projectile) => projectile.kind === 'bubble_shot'));
  advanceUntil(game, () => game.score > 1, 4, 'The bubble projectile destroys an enemy');
});

test('shield drains, delays regeneration, recovers from a cell, and collapses at zero', () => {
  const game = new Game(centeredRandom);
  game.act('shield', FORWARD);
  assert.equal(game.shieldActive, true);
  advance(game, 2);
  assert.ok(game.shieldEnergy > 47 && game.shieldEnergy < 49);
  game.act('shield', FORWARD);
  const drained = game.shieldEnergy;
  advance(game, 1);
  assert.equal(game.shieldEnergy, drained);
  advance(game, 0.75);
  assert.ok(game.shieldEnergy > drained);
  const recovered = game.shieldEnergy;
  collectCenteredPickup(game, 'shield');
  assert.ok(Math.abs(game.shieldEnergy - recovered - 30) < 0.0001);
  game.act('shield', FORWARD);
  advanceUntil(game, () => !game.shieldActive, 4, 'Sustained use collapses the shield');
  assert.equal(game.shieldEnergy, 0);
  game.act('shield', FORWARD);
  assert.equal(game.shieldActive, false, 'An empty shield cannot immediately reactivate');
});

test('enemy mouths attach and damage the hull, and cannon fire or shields remove them', () => {
  const game = new Game(centeredRandom);
  const hasLatch = () => game.latchedMouths.length > 0;
  advanceUntil(game, hasLatch, 15, 'An undefended enemy reaches the cockpit');
  const firstLatch = game.latchedMouths[0]!;
  game.act('primary', FORWARD);
  assert.ok(!game.latchedMouths.includes(firstLatch));

  advanceUntil(game, hasLatch, 6, 'Another enemy reaches the cockpit');
  const previousHealth = game.health;
  advanceUntil(game, () => game.health < previousHealth, 2, 'Latched parasites damage the hull over time');
  const secondLatch = game.latchedMouths[0]!;
  game.act('shield', FORWARD);
  advanceUntil(game, () => !game.latchedMouths.includes(secondLatch), 0.8, 'Shield energy clears the attached parasite');
  assert.ok(game.shieldEnergy < 100);

  if (game.shieldActive) {
    game.act('shield', FORWARD);
  }
  advanceUntil(game, () => game.stage === 'defeat', 20, 'Leaving enemy attacks unanswered eventually breaches the hull');
  assert.equal(game.health, 0);
  assert.ok(game.drainSounds().includes('human_hit'));
  const bombs = game.bombs;
  game.act('bomb', FORWARD);
  game.act('primary', FORWARD);
  assert.equal(game.bombs, bombs, 'Defeat blocks weapons until restart');
  assert.deepEqual(game.drainSounds(), []);
  game.restart();
  assert.equal(game.health, game.maxHealth);
  assert.equal(game.latchedMouths.length, 0);
});

test('off-axis pickups and enemies cannot intercept a shot aimed at a more distant target', () => {
  const game = new Game(() => 0.99);
  advanceUntil(game, () => game.enemies.length === 1, 2, 'Scout spawned');
  const scout = game.enemies[0];
  scout.position.set(20, 0, -100);
  const pickup = { id: -1, kind: 'missile' as const, position: new Vector3(4, 0, -20), radius: 2.2, ttl: 18 };
  game.powerups.push(pickup);
  game.act('primary', FORWARD);
  assert.equal(game.missiles, 0);
  assert.equal(game.score, 0);
  advance(game, 0.16);
  scout.position.set(0, 0, -100);
  game.act('primary', FORWARD);
  assert.equal(game.score, 1);
  assert.equal(game.missiles, 0);
});

test('the gun hits the nearest surface and ignores objects behind the ship', () => {
  const game = new Game(centeredRandom);
  for (const [id, z] of [[1, -20], [2, -10], [3, 5]]) {
    game.powerups.push({ id, kind: 'missile', position: new Vector3(0, 0, z), radius: 2.2, ttl: 18 });
  }
  game.act('primary', FORWARD);
  assert.deepEqual(game.powerups.map(p => p.id), [1, 3]);
  assert.equal(game.missiles, 4);
});

test('boss attacks and player bubble shots both have enough range at first contact', () => {
  const game = new Game(centeredRandom);
  game.stage = 'approach';
  game.planetPosition.z = -130;
  game.tick(FRAME, FORWARD);
  const boss = game.enemies[0];
  assert.equal(boss.kind, 'boss');
  game.bubbleAmmo = 1;
  game.act('bubble', FORWARD);
  const shot = game.projectiles[0];
  assert.ok(shot.ttl * shot.velocity.length() > boss.position.length());
  advanceUntil(game, () => game.latchedMouths.some(mouth => mouth.isBoss), 8, 'Opening volley reaches the cockpit');
});

test('an escort that drifts past the cockpit cannot keep firing from behind', () => {
  const game = new Game(centeredRandom);
  game.stage = 'boss';
  game.enemies.push({
    id: -1, kind: 'escort', hp: 2, radius: 1.8, position: new Vector3(4, 0, -0.1),
    velocity: new Vector3(0, 0, 10), attackCooldown: 0,
  });
  game.tick(0.05, FORWARD);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.projectiles.length, 0);
  assert.equal(game.latchedMouths.length, 0);
});
