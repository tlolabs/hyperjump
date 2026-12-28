extends RefCounted
## Simulation coordinates are relative to the visible firing area, origin top left.
## All movement, timers and scoring run on the same fixed clock.

enum Stage { WAVE, REFIT, JUMP, BOSS, WON, LOST }
enum Kind { SCOUT, BRUTE, SENTINEL, PARASITE, OVERMIND, MISSILES, BUBBLES, CELL, REPAIR }
enum Upgrade { CANNON, ARMOR, CAPACITOR }
const WAVES := [8, 12, 16]
const HP := [2, 5, 3, 1, 96]
const POINTS := [100, 250, 175, 50, 5000]
const WIDTH := [0.19, 0.245, 0.18, 0.115, 0.76, 0.09, 0.09, 0.09, 0.09]
const CENTER := Vector2(0.5, 0.5)
const SHOT_INTERVAL := 0.14
const LOCK_TIME := 3.2

class Contact:
	var kind: int
	var hp: int
	var max_hp: int
	var origin: Vector2
	var pos: Vector2
	var phase: float
	var age := 0.0
	var duration: float
	var depth := 1.0
	var fire_at := INF
	var flash := 0.0

	func _init(type: int, start: Vector2, life: float, offset: float) -> void:
		kind = type
		pos = start
		origin = start
		duration = life
		phase = offset
		max_hp = HP[type] if type < HP.size() else 1
		hp = max_hp

	func size_factor() -> float:
		return WIDTH[kind] / depth

	func incoming() -> float:
		return age / duration

	func animate(dt: float) -> void:
		age += dt
		if kind == Kind.OVERMIND:
			pos = Vector2(0.5 + 0.21 * sin(age * 0.81), 0.37 + 0.13 * cos(age * 1.42))
			depth = 1.0 + 1.8 * pow(maxf(0.0, 1.0 - age / 1.6), 2.0)
		elif kind > Kind.OVERMIND:
			pos = origin + Vector2(0.025 * sin(phase + age), 0.03 * sin(age * 1.8))
			depth = 0.94 + 0.06 * cos(age * 4.0)
		elif kind == Kind.PARASITE:
			pos = origin.lerp(CENTER, incoming() * 0.65)
			depth = lerpf(1.55, 0.56, incoming())
		else:
			# Project the formation from an approach plane towards the cockpit.
			var z := lerpf(2.65, 0.52, incoming())
			var weave := 0.115 if kind == Kind.SENTINEL else 0.055
			var point := Vector3((origin.x - 0.5) * z, (origin.y - 0.5) * z, z)
			point.x += sin(age * 1.3 + phase) * weave * minf(z, 1.4)
			point.y += cos(age * 1.85 + phase) * 0.065 * minf(z, 1.4)
			pos = CENTER + Vector2(point.x, point.y) / point.z
			depth = point.z


class Missile:
	var target: Contact
	var from: Vector2
	var pos: Vector2
	var age := 0.0
	var side: float

	func _init(enemy: Contact, direction: float) -> void:
		target = enemy
		side = direction
		from = Vector2(0.5 + side * 0.46, 1.1)
		pos = from


signal effect(event: String, pos: Vector2, value: int)
var stage := Stage.WAVE
var wave := 0
var elapsed := 0.0
var score := 0
var kills := 0
var chain := 0
var best_chain := 0
var chain_time := 0.0
var shots := 0
var hits := 0
var hull := 6
var max_hull := 6
var energy := 100.0
var shield := false
var regen_wait := 0.0
var invulnerable := 0.0
var missiles := 4
var bubbles := 2
var bombs := 1
var cooldown := 0.0
var interval := SHOT_INTERVAL
var slow := 0.0
var parasite_time := 0.0
var lock := 0.0
var locked := false
var jump_time := 0.0
var beacon := CENTER
var aim := CENTER
var field := Vector2(1280, 520)
var contacts: Array[Contact] = []
var rockets: Array[Missile] = []
var boss: Contact
var boss_phase := 0
var reinforcements := 0.0
var volley_in := 2.5
var charge := 0.0
var emitter_hp := 0
var wing := 1
var upgrades: Array[int] = [0, 0, 0]
var spawned := 0
var resolved := 0
var next_spawn := 0.35
var supply_clock := 5.0
var rng := RandomNumberGenerator.new()
var elite := false


func _init(run_seed: int, veteran := false) -> void:
	rng.seed = run_seed
	elite = veteran


func active() -> bool:
	return stage == Stage.WAVE or stage == Stage.JUMP or stage == Stage.BOSS


func multiplier() -> int:
	return mini(5, 1 + int(chain / 4.0))


func distance(a: Vector2, b: Vector2) -> float:
	return ((a - b) * field).length() / minf(field.x, field.y)


func target_point(actor: Contact) -> Vector2:
	if actor != boss:
		return actor.pos
	var socket := Vector2(0, -0.06) if charge <= 0 else Vector2(wing * 0.29, -0.095)
	return actor.pos + socket * actor.size_factor() * minf(field.x, field.y) / field


func target_at(point: Vector2, hostile_only := false) -> Contact:
	var best: Contact
	var nearest := INF
	for actor in contacts:
		if hostile_only and actor.kind > Kind.OVERMIND:
			continue
		var miss := distance(point, target_point(actor))
		var radius := actor.size_factor() * 0.46
		if actor == boss:
			radius *= 0.27 if charge > 0 else 0.39
		# A modest assist keeps distant scouts and pickups tappable on phones.
		if miss <= maxf(radius, 0.044) + 0.013 and miss < nearest:
			nearest = miss
			best = actor
	return best


func shoot() -> void:
	if not active() or cooldown > 0.0 or stage == Stage.JUMP:
		return
	cooldown = interval
	shots += 1
	effect.emit("pulse", aim, shots)
	if parasite_time > 0.0:
		hits += 1
		parasite_time = 0.0
		effect.emit("burst", CENTER, 0)
		return
	var actor := target_at(aim)
	if actor:
		hits += 1
		hit(actor, 1)


func use(action: String) -> void:
	if not active() or stage == Stage.JUMP:
		return
	match action:
		"shield":
			if shield:
				shield = false
			elif energy >= 12.0:
				shield = true
				parasite_time = 0.0
			else:
				effect.emit("recharging", CENTER, 0)
				return
			effect.emit("shield", CENTER, int(shield))
		"missile":
			var target := target_at(aim, true)
			if not target:
				target = closest(aim)
			if missiles <= 0 or not target:
				effect.emit("no_target" if missiles > 0 else "empty", aim, 0)
				return
			missiles -= 1
			rockets.append(Missile.new(target, -1.0 if missiles % 2 else 1.0))
			effect.emit("missile", target_point(target), 0)
		"bubble":
			if bubbles <= 0:
				effect.emit("empty", aim, 0)
				return
			bubbles -= 1
			slow = minf(6.0, slow + 3.0)
			effect.emit("bubble", aim, 0)
			for actor in contacts.duplicate():
				if actor.kind <= Kind.OVERMIND and distance(aim, target_point(actor)) < 0.31:
					hit(actor, 4)
		"bomb":
			if bombs <= 0:
				effect.emit("empty", aim, 0)
				return
			bombs -= 1
			parasite_time = 0.0
			effect.emit("nova", CENTER, 0)
			for actor in contacts.duplicate():
				if actor.kind <= Kind.OVERMIND:
					hit(actor, 12)


func closest(point: Vector2) -> Contact:
	var nearest: Contact
	var best := INF
	for actor in contacts:
		if actor.kind > Kind.OVERMIND:
			continue
		var d := distance(point, target_point(actor))
		if d < best:
			nearest = actor
			best = d
	return nearest


func hit(actor: Contact, damage: int) -> void:
	if not active() or not contacts.has(actor):
		return
	actor.flash = 0.075
	if actor == boss and charge > 0:
		var impact := target_point(actor)
		emitter_hp -= damage
		if emitter_hp <= 0:
			score += 400
			charge = 0.0
			effect.emit("burst", impact, 400)
		else:
			effect.emit("hit", impact, damage)
		return
	actor.hp = maxi(0, actor.hp - damage)
	if actor.hp > 0:
		effect.emit("hit", target_point(actor), damage)
		return
	contacts.erase(actor)
	if actor.kind >= Kind.MISSILES:
		collect(actor)
		return
	if actor.kind < Kind.PARASITE:
		if stage == Stage.WAVE:
			resolved += 1
		kills += 1
		chain += 1
		best_chain = maxi(best_chain, chain)
		chain_time = 3.4
	var reward: int = POINTS[actor.kind] * multiplier()
	score += reward
	effect.emit("burst", actor.pos, reward)
	if actor == boss:
		score += hull * 250 + int(maxf(0.0, 100.0 - elapsed)) * 10
		stage = Stage.WON
		effect.emit("win", actor.pos, score)
	elif actor.kind < Kind.PARASITE and kills % 5 == 0:
		drop(actor.pos)


func collect(actor: Contact) -> void:
	match actor.kind:
		Kind.MISSILES: missiles += 3
		Kind.BUBBLES: bubbles += 2
		Kind.CELL: energy = 100.0
		Kind.REPAIR: hull = mini(max_hull, hull + 2)
	score += 75
	effect.emit("supply", actor.pos, actor.kind)


func drop(point: Vector2) -> void:
	var kind := rng.randi_range(Kind.MISSILES, Kind.CELL)
	if hull <= max_hull - 2 and rng.randf() < 0.55:
		kind = Kind.REPAIR
	elif kind == Kind.CELL and energy > 90:
		kind = Kind.MISSILES
	contacts.append(Contact.new(kind, point.clamp(Vector2(0.1, 0.13), Vector2(0.9, 0.86)), 6.0, 0.0))


func hurt(amount: int, parasite := false) -> void:
	if shield:
		energy = maxf(0.0, energy - amount * 14.0)
		shield = energy > 0.0
		effect.emit("deflect", CENTER, 0)
		return
	if parasite and parasite_time == 0.0:
		parasite_time = 0.95
		effect.emit("latch", CENTER, 0)
		return
	if invulnerable > 0.0:
		return
	invulnerable = 0.65
	hull = maxi(0, hull - amount)
	chain = 0
	effect.emit("damage", CENTER, amount)
	if hull == 0:
		stage = Stage.LOST


func spawn(kind: int) -> Contact:
	var point := CENTER
	for attempt in 10:
		point = Vector2(rng.randf_range(0.14, 0.86), rng.randf_range(0.19, 0.8))
		var neighbor := closest(point)
		if not neighbor or distance(neighbor.pos, point) > 0.28:
			break
	var duration := (7.3 - wave * 0.8) * (0.78 if elite else 1.0)
	var actor := Contact.new(kind, point, duration, rng.randf() * TAU)
	match kind:
		Kind.SENTINEL: actor.fire_at = duration * 0.45
		Kind.BRUTE:
			actor.duration += 0.85
			actor.fire_at = duration * 0.68
		Kind.OVERMIND:
			actor.duration = INF
			actor.fire_at = 2.45
			if elite:
				actor.max_hp = 128
				actor.hp = actor.max_hp
	actor.animate(0)
	contacts.append(actor)
	return actor


func refit(choice: int) -> void:
	if stage != Stage.REFIT or choice < 0 or choice >= upgrades.size():
		return
	upgrades[choice] += 1
	match choice:
		Upgrade.CANNON: interval *= 0.77
		Upgrade.ARMOR:
			max_hull += 2
			hull = mini(max_hull, hull + 4)
		Upgrade.CAPACITOR:
			bombs += 1
			missiles += 4
			bubbles += 1
	wave += 1
	spawned = 0
	resolved = 0
	next_spawn = 0.4
	stage = Stage.WAVE
	effect.emit("wave", CENTER, wave)


func finish_wave() -> void:
	for actor in contacts:
		if actor.kind >= Kind.MISSILES:
			collect(actor)
	contacts.clear()
	rockets.clear()
	shield = false
	energy = 100.0
	parasite_time = 0
	slow = 0
	chain = 0
	if wave + 1 < WAVES.size():
		stage = Stage.REFIT
	else:
		stage = Stage.JUMP
		effect.emit("jump", CENTER, 0)


func tick_jump(dt: float) -> void:
	jump_time += dt
	beacon = CENTER + Vector2(sin(jump_time * 1.45) * 0.13, cos(jump_time * 2.0) * 0.15)
	locked = distance(aim, beacon) < 0.145
	if locked:
		lock += dt
	if lock >= LOCK_TIME:
		score += 250 + int(maxf(0.0, 8.0 - jump_time)) * 100
		stage = Stage.BOSS
		boss = spawn(Kind.OVERMIND)
		reinforcements = 3.5
		supply_clock = 2.7
		effect.emit("boss", CENTER, 0)


func tick_boss(dt: float) -> void:
	if boss_phase == 0 and boss.hp * 2 <= boss.max_hp:
		boss_phase = 1
		reinforcements = 0
		volley_in = minf(volley_in, 1.1)
		effect.emit("rage", boss.pos, 0)
	reinforcements -= dt
	if reinforcements <= 0.0:
		spawn(Kind.SENTINEL if boss_phase else Kind.SCOUT)
		reinforcements = 2.1 if boss_phase else 3.2
	# The eye closes during a volley. A timed interruption rewards accurate
	# fire, while a shield can absorb a missed shot at the cost of energy.
	if charge > 0.0:
		charge = maxf(0, charge - dt)
		if charge <= 0.0:
			emitter_hp = 0
			effect.emit("volley", boss.pos, 0)
			hurt(2)
	else:
		volley_in -= dt
		if volley_in <= 0.0:
			volley_in = 3.8 if boss_phase else 5.0
			wing *= -1
			emitter_hp = 7 if elite else 5
			charge = 2.6 if elite else 3.3
			effect.emit("charge", target_point(boss), 0)


func tick_spawns(dt: float) -> void:
	supply_clock -= dt
	if supply_clock <= 0:
		drop(Vector2(rng.randf_range(0.16, 0.84), rng.randf_range(0.22, 0.78)))
		supply_clock = 7.5
	if stage == Stage.WAVE:
		next_spawn -= dt
		if next_spawn <= 0.0 and spawned < WAVES[wave]:
			var kind := Kind.SCOUT
			if spawned % 4 == 3:
				kind = Kind.BRUTE
			elif wave > 0 and spawned % 3 == 1:
				kind = Kind.SENTINEL
			spawn(kind)
			spawned += 1
			next_spawn = [1.45, 1.08, 0.85][wave] * (0.77 if elite else 1.0)
	else:
		tick_boss(dt)


func tick_rockets(dt: float) -> void:
	for rocket in rockets.duplicate():
		rocket.age += dt
		if not contacts.has(rocket.target):
			rocket.target = closest(rocket.pos)
		if not rocket.target:
			rockets.erase(rocket)
			missiles += 1
			continue
		var t := minf(1, rocket.age / 0.43)
		rocket.pos = rocket.from.lerp(target_point(rocket.target), t)
		rocket.pos.x += sin(t * PI) * rocket.side * 0.075
		if t >= 1.0:
			rockets.erase(rocket)
			hit(rocket.target, 7)
			if not active():
				return


func tick(dt: float, firing: bool) -> void:
	if not active():
		return
	elapsed += dt
	if stage == Stage.JUMP:
		tick_jump(dt)
		return
	cooldown = maxf(0.0, cooldown - dt)
	invulnerable = maxf(0.0, invulnerable - dt)
	slow = maxf(0.0, slow - dt)
	chain_time = maxf(0.0, chain_time - dt)
	if chain_time <= 0.0:
		chain = 0
	if shield:
		regen_wait = 1.4
		energy = maxf(0.0, energy - dt * 17.0)
		if energy == 0:
			shield = false
			effect.emit("shield", CENTER, 0)
	elif regen_wait > 0:
		regen_wait -= dt
	else:
		energy = minf(100, energy + dt * (10.0 + 5.0 * upgrades[Upgrade.CAPACITOR]))
	if firing:
		shoot()
	if not active():
		return
	tick_rockets(dt)
	if not active():
		return
	if parasite_time > 0.0:
		parasite_time -= dt
		if parasite_time <= 0:
			parasite_time = 1.15
			hurt(1)
			if not active():
				return
	var enemy_dt := dt * (0.3 if slow > 0.0 else 1.0)
	tick_spawns(enemy_dt)
	if not active():
		return
	for actor in contacts.duplicate():
		actor.flash = maxf(0.0, actor.flash - dt)
		actor.animate(enemy_dt)
		if actor.age >= actor.fire_at:
			actor.fire_at = actor.age + (1.3 if boss_phase else 2.3) if actor == boss else INF
			var leech := Contact.new(Kind.PARASITE, actor.pos, 2.0 if elite else 2.65, 0.0)
			leech.animate(0)
			contacts.append(leech)
			effect.emit("spit", actor.pos, 0)
		if actor.age >= actor.duration:
			contacts.erase(actor)
			if actor.kind <= Kind.PARASITE:
				if actor.kind != Kind.PARASITE and stage == Stage.WAVE:
					resolved += 1
				hurt(2 if actor.kind == Kind.BRUTE else 1, actor.kind == Kind.PARASITE)
				if not active():
					return
	if stage == Stage.WAVE and resolved == WAVES[wave]:
		finish_wave()
