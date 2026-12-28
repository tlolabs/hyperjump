import { Vector3 } from 'three';

export type Stage = 'assault' | 'approach' | 'boss' | 'victory' | 'defeat';
export type GameAction = 'primary' | 'missile' | 'bubble' | 'bomb' | 'shield';
export type SoundName = 'laser' | 'missile' | 'human_hit' | 'boss' | 'alien';
export type EnemyKind = 'scout' | 'brute' | 'escort' | 'boss';
export type PowerupKind = 'missile' | 'bubble' | 'shield';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  position: Vector3;
  velocity: Vector3;
  hp: number;
  radius: number;
  attackCooldown: number;
}

export interface Projectile {
  id: number;
  kind: 'missile' | 'bubble_shot' | 'mouth';
  position: Vector3;
  velocity: Vector3;
  radius: number;
  damage: number;
  source: 'player' | 'enemy';
  ttl: number;
  target?: Enemy;
}

export interface Powerup {
  id: number;
  kind: PowerupKind;
  position: Vector3;
  radius: number;
  ttl: number;
}

export interface Burst {
  id: number;
  position: Vector3;
  color: string;
  ttl: number;
  duration: number;
}

export interface LatchedMouth {
  id: number;
  position: Vector3;
  damageTimer: number;
  isBoss: boolean;
}

const PLANET_START = 420;
const PLANET_DESTINATION = 130;
const BOSS_HULL = 38;
const WORLD_UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, -1);
const POWERUPS: readonly PowerupKind[] = ['missile', 'bubble', 'shield'];
const ENEMY_STATS = {
  scout: { hull: 1, radius: 1.8, cooldown: 2.6 },
  brute: { hull: 3, radius: 2.25, cooldown: 1.8 },
  escort: { hull: 2, radius: 1.8, cooldown: 2.0 },
  boss: { hull: BOSS_HULL, radius: 7.6, cooldown: 1.2 },
};

// Three.js coordinates: X right, Y up, and the ship at the origin facing -Z.
export class Game {
  readonly maxHealth = 6;
  readonly assaultTarget = 12;
  readonly planetPosition = new Vector3(0, -40, -PLANET_START);
  readonly enemies: Enemy[] = [];
  readonly projectiles: Projectile[] = [];
  readonly powerups: Powerup[] = [];
  readonly bursts: Burst[] = [];
  readonly latchedMouths: LatchedMouth[] = [];

  stage: Stage = 'assault';
  elapsed = 0;
  score = 0;
  health = this.maxHealth;
  bombs = 3;
  missiles = 0;
  bubbleAmmo = 0;
  shieldEnergy = 100;
  shieldActive = false;
  message = 'Shoot power bubbles to collect upgrades';
  flashTimer = 0;
  bombFlashTimer = 0;
  muzzleTimer = 0;
  kills = 0;
  planetVisible = false;

  private readonly random: () => number;
  private readonly aim = FORWARD.clone();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly sounds: SoundName[] = [];
  private boss: Enemy | null = null;
  private nextId = 1;
  private cooldown = 0;
  private spawnTimer = 0;
  private spawnInterval = 1.15;
  private enemySpeed = 10;
  private addSpawnTimer = 0;
  private powerupSpawnTimer = 0;
  private shieldRegenDelay = 0;
  private shieldPurgeProgress = 0;
  private defeatProgress = 0;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  get planetDistance(): number {
    return -this.planetPosition.z;
  }

  get bossHealth(): number | null {
    return this.stage === 'boss' ? this.boss?.hp ?? null : null;
  }

  get progress(): number {
    switch (this.stage) {
      case 'assault':
        return Math.min(1, this.kills / this.assaultTarget);
      case 'approach':
        return (PLANET_START - this.planetDistance) / (PLANET_START - PLANET_DESTINATION);
      case 'boss':
        return 1 - (this.bossHealth ?? 0) / BOSS_HULL;
      case 'victory':
        return 1;
      case 'defeat':
        return this.defeatProgress;
    }
  }

  get nav(): string {
    if (this.stage === 'assault') return `Clear ${this.assaultTarget - this.kills} hostiles`;
    if (!this.planetVisible) return 'Sweep for hostiles';

    this.right.crossVectors(this.aim, WORLD_UP).normalize();
    this.up.crossVectors(this.right, this.aim);
    const directions: string[] = [];
    const horizontal = this.planetPosition.dot(this.right);
    const vertical = this.planetPosition.dot(this.up);
    if (this.planetPosition.dot(this.aim) < 0) directions.push('BEHIND');
    if (horizontal > 12) directions.push('RIGHT');
    else if (horizontal < -12) directions.push('LEFT');
    if (vertical > 10) directions.push('UP');
    else if (vertical < -10) directions.push('DOWN');
    return `${directions.join(' ') || 'LOCKED'} · ${Math.floor(this.planetPosition.length())} km`;
  }

  restart(): void {
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.powerups.length = 0;
    this.bursts.length = 0;
    this.latchedMouths.length = 0;
    this.sounds.length = 0;
    this.aim.copy(FORWARD);
    this.planetPosition.set(0, -40, -PLANET_START);
    this.planetVisible = false;
    this.boss = null;
    this.stage = 'assault';
    this.elapsed = 0;
    this.score = 0;
    this.health = this.maxHealth;
    this.bombs = 3;
    this.missiles = 0;
    this.bubbleAmmo = 0;
    this.shieldEnergy = 100;
    this.shieldActive = false;
    this.message = 'Shoot power bubbles to collect upgrades';
    this.flashTimer = 0;
    this.bombFlashTimer = 0;
    this.muzzleTimer = 0;
    this.kills = 0;
    this.cooldown = 0;
    this.spawnTimer = 0;
    this.spawnInterval = 1.15;
    this.enemySpeed = 10;
    this.addSpawnTimer = 0;
    this.powerupSpawnTimer = 0;
    this.shieldRegenDelay = 0;
    this.shieldPurgeProgress = 0;
    this.defeatProgress = 0;
  }

  drainSounds(): SoundName[] {
    return this.sounds.splice(0);
  }

  act(action: GameAction, aim: Vector3): void {
    if (this.isFinished()) return;
    this.aim.copy(aim);

    if (action === 'shield') {
      this.toggleShield();
      return;
    }
    if (action === 'bomb') {
      this.launchBomb();
      return;
    }
    if (this.cooldown > 0) return;

    if (action === 'primary') this.firePrimary();
    else if (action === 'missile' && this.missiles > 0) this.fireMissile();
    else if (action === 'bubble' && this.bubbleAmmo > 0) this.fireBubbleGun();
  }

  tick(delta: number, aim: Vector3): void {
    if (!(delta > 0)) return;
    const dt = Math.min(delta, 0.05);
    this.aim.copy(aim);
    this.elapsed += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.bombFlashTimer = Math.max(0, this.bombFlashTimer - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i].ttl -= dt;
      if (this.bursts[i].ttl <= 0) this.bursts.splice(i, 1);
    }
    if (this.isFinished()) return;

    this.updateShield(dt);
    this.updatePlanet(dt);
    this.updatePowerups(dt);
    this.updateProjectiles(dt);
    if (this.isFinished()) return;
    this.updateLatchedMouths(dt);
    if (this.isFinished()) return;
    this.updateSpawns(dt);
    this.updateEnemies(dt);
  }

  private isFinished(): boolean {
    return this.stage === 'victory' || this.stage === 'defeat';
  }

  private uniform(min: number, max: number): number {
    return min + this.random() * (max - min);
  }

  private spawnEnemy(kind: EnemyKind): void {
    const isBoss = kind === 'boss';
    const position = isBoss
      ? new Vector3(0, 8, -150)
      : new Vector3(this.uniform(-24, 24), this.uniform(-16, 16), -this.uniform(85, 125));
    const speed = kind === 'brute' ? this.enemySpeed * 0.82 : this.enemySpeed;
    const stats = ENEMY_STATS[kind];
    const enemy: Enemy = {
      id: this.nextId++,
      kind,
      position,
      velocity: isBoss ? new Vector3(0, 0, 1.5) : position.clone().normalize().multiplyScalar(-speed),
      hp: stats.hull,
      radius: stats.radius,
      attackCooldown: stats.cooldown,
    };
    this.enemies.push(enemy);
    this.sounds.push(isBoss ? 'boss' : 'alien');
    if (isBoss) {
      this.boss = enemy;
      this.message = 'Boss contact. Shield the cockpit.';
    }
  }

  private spawnPowerup(kind: PowerupKind, dropPosition?: Vector3): void {
    const position = dropPosition
      ? dropPosition.clone().add(new Vector3(this.uniform(-3, 3), this.uniform(-2, 2), 0))
      : new Vector3(this.uniform(-22, 22), this.uniform(-14, 14), -this.uniform(90, 135));
    this.powerups.push({ id: this.nextId++, kind, position, radius: 2.2, ttl: 18 });
  }

  private firePrimary(): void {
    this.cooldown = 0.14;
    this.muzzleTimer = 0.05;
    this.sounds.push('laser');

    if (this.latchedMouths.length) {
      this.latchedMouths.shift();
      this.addBurst(this.aim.clone().multiplyScalar(5), '#ffa640', 0.18);
      this.message = 'Parasite blasted off';
      return;
    }

    const target = this.findHitscanTarget();
    if (!target) return;
    if ('hp' in target) {
      target.hp -= 1;
      this.addBurst(target.position, '#ff8c33', 0.16);
      if (target.hp <= 0) this.destroyEnemy(target);
    } else {
      this.collectPowerup(target);
    }
  }

  private fireMissile(): void {
    const target = this.findHitscanTarget();
    this.missiles--;
    this.cooldown = 0.3;
    this.sounds.push('missile');
    this.projectiles.push({
      id: this.nextId++,
      kind: 'missile',
      position: this.aim.clone().multiplyScalar(2),
      velocity: this.aim.clone().multiplyScalar(45),
      radius: 1,
      damage: 5,
      source: 'player',
      ttl: 5,
      target: target && 'hp' in target ? target : this.boss ?? this.enemies[0],
    });
    this.message = 'Missile away';
  }

  private fireBubbleGun(): void {
    this.bubbleAmmo--;
    this.cooldown = 0.24;
    this.projectiles.push({
      id: this.nextId++,
      kind: 'bubble_shot',
      position: this.aim.clone().multiplyScalar(1.8),
      velocity: this.aim.clone().multiplyScalar(28),
      radius: 1.2,
      damage: 3,
      source: 'player',
      ttl: 6, // Reach the Overmind even when it first appears 150 units away.
    });
    this.message = 'Bubble gun fired';
  }

  private launchBomb(): void {
    if (this.bombs === 0) return;
    this.bombs--;
    this.bombFlashTimer = 0.28;
    this.message = this.latchedMouths.length ? 'Nova bomb detonated. Hull cleared.' : 'Nova bomb detonated';
    this.latchedMouths.length = 0;

    for (const enemy of [...this.enemies]) {
      this.addBurst(enemy.position, '#bff2ff', enemy.kind === 'boss' ? 0.28 : 0.22);
      if (enemy.kind === 'boss') {
        enemy.hp = Math.max(0, enemy.hp - 8);
        if (enemy.hp > 0) continue;
      }
      this.destroyEnemy(enemy, true);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].source === 'enemy') this.projectiles.splice(i, 1);
    }
  }

  private toggleShield(): void {
    if (this.shieldActive) {
      this.shieldActive = false;
      this.message = 'Shield lowered';
    } else if (this.shieldEnergy > 8) {
      this.shieldActive = true;
      this.shieldPurgeProgress = 0;
      this.message = 'Shield raised';
    } else {
      this.message = 'Shield too weak';
    }
  }

  private findHitscanTarget(): Enemy | Powerup | null {
    let bestTarget: Enemy | Powerup | null = null;
    let bestDistance = Infinity;
    const consider = (target: Enemy | Powerup, radius: number) => {
      const forwardDistance = target.position.dot(this.aim);
      if (forwardDistance <= 0) return;
      // The first surface along the sight line wins, regardless of list order.
      const missSq = Math.max(0, target.position.lengthSq() - forwardDistance ** 2);
      if (missSq > radius ** 2) return;
      const distance = forwardDistance - Math.sqrt(radius ** 2 - missSq);
      if (distance < bestDistance) {
        bestTarget = target;
        bestDistance = distance;
      }
    };
    for (const powerup of this.powerups) consider(powerup, powerup.radius);
    for (const enemy of this.enemies) {
      consider(enemy, enemy.radius * (enemy.kind === 'boss' ? 1.55 : 1));
    }
    return bestTarget;
  }

  private collectPowerup(powerup: Powerup): void {
    this.powerups.splice(this.powerups.indexOf(powerup), 1);
    this.addBurst(powerup.position, '#a6f5ff', 0.22);
    if (powerup.kind === 'missile') {
      this.missiles += 4;
      this.message = 'Missiles loaded';
    } else if (powerup.kind === 'bubble') {
      this.bubbleAmmo += 10;
      this.message = 'Bubble gun charged';
    } else {
      this.shieldEnergy = Math.min(100, this.shieldEnergy + 30);
      this.message = 'Shield cell collected';
    }
  }

  private destroyEnemy(enemy: Enemy, byBomb = false): void {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
    if (!byBomb) this.addBurst(enemy.position, '#ff8c33', 0.18);

    if (enemy.kind === 'boss') {
      this.score += 25;
      this.boss = null;
      this.stage = 'victory';
      this.message = 'Boss destroyed. Planet secured.';
      return;
    }

    this.score++;
    this.kills++;
    if (this.random() <= 0.34) {
      const roll = this.random();
      const kind = roll < 0.42 ? 'missile' : roll < 0.84 ? 'bubble' : 'shield';
      this.spawnPowerup(kind, enemy.position);
    }
    if (this.stage === 'assault' && this.kills >= this.assaultTarget) {
      this.stage = 'approach';
      this.planetVisible = true;
      this.spawnTimer = 0;
      this.message = 'Alien line broken. Follow the nav marker.';
    }
  }

  private addBurst(position: Vector3, color: string, duration: number): void {
    this.bursts.push({ id: this.nextId++, position: position.clone(), color, ttl: duration, duration });
  }

  private damagePlayer(amount: number): void {
    if (this.shieldActive) {
      this.shieldEnergy = Math.max(0, this.shieldEnergy - amount * 16);
      this.shieldRegenDelay = 1.6;
      this.flashTimer = 0.08;
      this.collapseShieldIfEmpty();
      return;
    }

    this.health = Math.max(0, this.health - amount);
    this.sounds.push('human_hit');
    this.flashTimer = 0.18;
    if (this.health === 0) {
      this.defeatProgress = this.progress;
      this.stage = 'defeat';
      this.message = 'Hull breach. Press R to restart';
    }
  }

  private attachMouth(damage: number): void {
    this.latchedMouths.push({
      id: this.nextId++,
      position: new Vector3(this.uniform(-0.45, 0.45), this.uniform(-0.35, 0.35), -2.5),
      damageTimer: 0.7,
      isBoss: damage > 1,
    });
    this.message = 'Parasite latched on. Raise shield.';
  }

  private collapseShieldIfEmpty(): void {
    if (this.shieldEnergy > 0) return;
    this.shieldActive = false;
    this.message = 'Shield collapsed';
  }

  private updateShield(dt: number): void {
    if (!this.shieldActive) {
      if (this.shieldRegenDelay > 0) this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
      else this.shieldEnergy = Math.min(100, this.shieldEnergy + 12 * dt);
      return;
    }

    const spent = Math.min(this.shieldEnergy, 26 * dt);
    this.shieldEnergy -= spent;
    this.shieldRegenDelay = 1.5;
    if (this.latchedMouths.length) {
      this.shieldPurgeProgress += spent;
      const detached = Math.min(this.latchedMouths.length, Math.floor(this.shieldPurgeProgress / 10));
      if (detached > 0) {
        this.latchedMouths.splice(0, detached);
        this.shieldPurgeProgress -= detached * 10;
        this.message = 'Shield burned off parasites';
      }
    } else {
      this.health = Math.min(this.maxHealth, this.health + spent / 20);
    }
    this.collapseShieldIfEmpty();
  }

  private updatePlanet(dt: number): void {
    if (this.stage !== 'approach') return;
    this.planetPosition.z = Math.min(-PLANET_DESTINATION, this.planetPosition.z + 54 * dt);
    if (this.planetDistance <= PLANET_DESTINATION) {
      this.stage = 'boss';
      this.spawnEnemy('boss');
    }
  }

  private updatePowerups(dt: number): void {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const powerup = this.powerups[i];
      powerup.ttl -= dt;
      if (powerup.ttl <= 0 || powerup.position.z >= 0) {
        this.powerups.splice(i, 1);
        continue;
      }
      powerup.position.z += 7 * dt;
      powerup.position.y += Math.sin(this.elapsed * 1.8 + powerup.position.x * 0.1) * 0.22 * dt;
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = 0; i < this.projectiles.length;) {
      const projectile = this.projectiles[i];
      projectile.ttl -= dt;
      if (projectile.ttl <= 0 || this.moveProjectile(projectile, dt)) {
        this.projectiles.splice(i, 1);
        if (this.isFinished()) return;
      } else {
        i++;
      }
    }
  }

  private moveProjectile(projectile: Projectile, dt: number): boolean {
    const { position, velocity, target } = projectile;
    if (target && this.enemies.includes(target)) {
      const desired = target.position.clone().sub(position).normalize();
      const speed = velocity.length();
      // Panda3D blends 22% of the target heading each frame. Scale it for a 60 Hz baseline.
      velocity.normalize().lerp(desired, 1 - Math.pow(0.78, dt * 60)).normalize().multiplyScalar(speed);
    }
    position.addScaledVector(velocity, dt);

    if (projectile.source === 'enemy') {
      if (position.lengthSq() > 4) return false;
      if (this.shieldActive) {
        this.addBurst(position, '#66e6ff', 0.16);
        this.damagePlayer(1);
      } else {
        this.attachMouth(projectile.damage);
      }
      return true;
    }

    const powerup = this.powerups.find((bubble) => position.distanceToSquared(bubble.position) <= bubble.radius ** 2);
    if (powerup) {
      this.collectPowerup(powerup);
      return true;
    }

    const enemy = this.enemies.find((alien) => position.distanceToSquared(alien.position) <= (alien.radius + projectile.radius) ** 2);
    if (!enemy) return false;
    enemy.hp -= projectile.damage;
    this.addBurst(position, projectile.kind === 'bubble_shot' ? '#73f2ff' : '#ffad47', 0.2);
    if (enemy.hp <= 0) this.destroyEnemy(enemy);
    return true;
  }

  private updateLatchedMouths(dt: number): void {
    for (const mouth of this.latchedMouths) {
      mouth.damageTimer -= dt;
      if (mouth.damageTimer > 0) continue;
      mouth.damageTimer = 0.8;
      this.damagePlayer(1);
      if (this.isFinished()) return;
      this.message = 'They are eating through the hull';
    }
  }

  private updateSpawns(dt: number): void {
    this.spawnTimer += dt;
    if (this.stage === 'assault' && this.spawnTimer >= this.spawnInterval) {
      this.spawnTimer = 0;
      this.spawnEnemy(this.random() < 0.26 ? 'brute' : 'scout');
      this.spawnInterval = Math.max(0.5, this.spawnInterval * 0.992);
      this.enemySpeed = Math.min(17, this.enemySpeed + 0.05);
    } else if (this.stage === 'approach' && this.spawnTimer >= 2.2) {
      this.spawnTimer = 0;
      this.spawnEnemy(this.random() < 0.35 ? 'brute' : 'escort');
    }

    if (this.stage !== 'assault') {
      this.powerupSpawnTimer += dt;
      if (this.powerupSpawnTimer >= (this.stage === 'approach' ? 6 : 8)) {
        this.powerupSpawnTimer = 0;
        this.spawnPowerup(POWERUPS[Math.floor(this.random() * POWERUPS.length)]);
      }
    }
  }

  private updateEnemies(dt: number): void {
    if (this.boss) {
      const { position } = this.boss;
      position.x = Math.sin(this.elapsed * 0.9) * 24;
      position.y = 8 + Math.sin(this.elapsed * 1.4) * 7;
      position.z = Math.min(-54, position.z + 1.5 * dt);

      this.addSpawnTimer += dt;
      if (this.addSpawnTimer >= 4.6) {
        this.addSpawnTimer = 0;
        this.spawnEnemy('escort');
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      enemy.attackCooldown -= dt;
      if (enemy.kind === 'boss') {
        if (enemy.attackCooldown <= 0) {
          enemy.attackCooldown = 1.1;
          this.fireEnemyMouth(enemy);
        }
        continue;
      }

      if (this.stage === 'boss' && enemy.kind === 'escort') {
        enemy.position.x += Math.sin(this.elapsed * 2 + enemy.position.y) * 2 * dt;
      }
      enemy.position.addScaledVector(enemy.velocity, dt);
      const collides = enemy.position.lengthSq() <= 2.1 ** 2;
      if (collides || enemy.position.z >= 0) {
        // An escort can drift past the cockpit. Retire it before it fires from behind.
        this.enemies.splice(i, 1);
        if (!collides) continue;
        this.addBurst(enemy.position, '#ff3333', 0.2);
        if (this.shieldActive) this.damagePlayer(1);
        else this.attachMouth(1);
      } else if (enemy.attackCooldown <= 0 && enemy.position.z > -70) {
        enemy.attackCooldown = enemy.kind === 'escort' ? 2.2 : 2.8;
        this.fireEnemyMouth(enemy);
      }
    }
  }

  private fireEnemyMouth(enemy: Enemy): void {
    const isBoss = enemy.kind === 'boss';
    const outward = enemy.position.clone().normalize();
    const speed = isBoss ? 25 : 18;
    this.projectiles.push({
      id: this.nextId++,
      kind: 'mouth',
      position: enemy.position.clone().addScaledVector(outward, -enemy.radius * 0.75),
      velocity: outward.multiplyScalar(-speed),
      radius: isBoss ? 1 : 0.7,
      damage: isBoss ? 2 : 1,
      source: 'enemy',
      ttl: enemy.position.length() / speed + 0.5,
    });
  }
}
