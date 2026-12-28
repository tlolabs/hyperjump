extends SceneTree

const Game := preload("res://mission.gd")
const K := Game.Kind
const S := Game.Stage
const DT := 1.0 / 60
var checks := 0
var failures := 0


func expect(ok: bool, detail: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("FAIL ", detail)


func _initialize() -> void:
	weapons()
	defense()
	progression()
	wing_attack()
	for index in 12:
		for hard in [false, true]:
			pilot(index, hard)
	print("Mission checks: %d, failures: %d" % [checks, failures])
	quit(int(failures > 0))


func empty_game() -> Game:
	var g := Game.new(91)
	g.next_spawn = 30
	g.supply_clock = 30
	return g


func weapons() -> void:
	var g := empty_game()
	var scout := g.spawn(K.SCOUT)
	g.aim = scout.pos
	g.shoot()
	g.shoot()
	expect(scout.hp == 1 and g.shots == 1, "pulse respects cooldown")
	for i in 12:
		g.aim = scout.pos
		g.tick(DT, true)
	expect(g.kills == 1 and g.score == 100 and g.shots == 2, "held pulse finishes scout")
	g.use("missile")
	expect(g.missiles == 4, "no target preserves ammo")
	var first := g.spawn(K.BRUTE)
	g.aim = first.pos
	g.use("missile")
	var second := g.spawn(K.BRUTE)
	g.hit(first, 5)
	for i in 30:
		g.tick(DT, false)
	expect(not g.contacts.has(second) and g.missiles == 3, "missile retargets in flight")
	var last := g.spawn(K.BRUTE)
	g.use("missile")
	g.hit(last, 5)
	g.tick(DT, false)
	expect(g.rockets.is_empty() and g.missiles == 3, "refund if all targets disappear")
	expect(g.multiplier() == 2 and g.best_chain == 4, "chain scores")
	for i in 210:
		g.tick(DT, false)
	expect(g.multiplier() == 1, "chain expires")
	var tank := g.spawn(K.BRUTE)
	g.aim = tank.pos
	g.use("bubble")
	g.tick(0.1, false)
	expect(tank.hp == 1 and tank.age < 0.031 and g.bubbles == 1, "bubble hits and slows")
	g.spawn(K.SCOUT)
	g.use("bomb")
	g.use("bomb")
	expect(g.bombs == 0 and not g.closest(g.aim), "nova multi-kill and no overdraft")
	for kind in [K.MISSILES, K.BUBBLES, K.CELL, K.REPAIR]:
		g = empty_game()
		g.hull = 2
		g.energy = 11
		g.contacts.append(Game.Contact.new(kind, Game.CENTER, 5, 0))
		g.shoot()
		expect(g.contacts.is_empty() and g.score == 75, "collectible %d" % kind)
		match kind:
			K.MISSILES: expect(g.missiles == 7, "missile supply")
			K.BUBBLES: expect(g.bubbles == 4, "bubble supply")
			K.CELL: expect(g.energy == 100, "shield cell")
			K.REPAIR: expect(g.hull == 4, "hull repair")


func defense() -> void:
	var g := empty_game()
	g.hurt(1, true)
	expect(g.parasite_time > 0.0, "parasite attaches")
	for i in 60:
		g.tick(DT, false)
	expect(g.hull == 5, "parasite eats hull")
	g.shoot()
	expect(g.parasite_time == 0, "fire shakes parasite")
	g.hurt(1, true)
	g.use("shield")
	expect(g.shield and g.parasite_time == 0, "shield purges parasite")
	g.hurt(1)
	expect(g.energy == 86 and g.hull == 5, "shield deflects")
	for i in 320:
		g.tick(DT, false)
	g.use("shield")
	expect(g.energy == 0 and not g.shield, "shield collapses and stays empty during delay")
	for i in 150:
		g.tick(DT, false)
	expect(g.energy > 12 and g.energy < 18, "shield regenerates")
	g = Game.new(17)
	for i in 2100:
		g.tick(DT, false)
	expect(g.hull == 0 and g.stage == S.LOST, "unattended loss")
	var elapsed := g.elapsed
	g.use("bomb")
	g.shoot()
	g.tick(DT, true)
	expect(g.elapsed == elapsed and g.shots == 0 and g.bombs == 1, "no input after loss")


func progression() -> void:
	var g := empty_game()
	g.hull = 1
	g.contacts.append(Game.Contact.new(K.MISSILES, Game.CENTER, 9, 0))
	g.finish_wave()
	var stamp := g.elapsed
	g.tick(1, true)
	g.refit(-1)
	expect(g.stage == S.REFIT and g.missiles == 7 and g.elapsed == stamp, "refit banks drops and stops time")
	g.refit(Game.Upgrade.ARMOR)
	g.refit(Game.Upgrade.ARMOR)
	expect(g.hull == 5 and g.max_hull == 8 and g.wave == 1, "armor applies once")
	g.finish_wave()
	g.refit(Game.Upgrade.CAPACITOR)
	expect(g.bombs == 2 and g.bubbles == 3 and g.wave == 2, "resupply")
	g.finish_wave()
	g.aim = Vector2.ZERO
	g.use("bomb")
	for i in 400:
		g.tick(DT, true)
	expect(g.stage == S.JUMP and g.lock == 0 and g.bombs == 2, "jump requires steering")
	for i in 200:
		g.aim = g.beacon
		g.tick(DT, false)
	expect(g.stage == S.BOSS and g.boss.hp == 96, "lock triggers boss")
	g.use("bomb")
	expect(g.boss.hp == 84, "boss resists nova")
	g.hit(g.boss, 40)
	g.tick(DT, false)
	expect(g.boss_phase == 1, "enraged phase")
	g.hit(g.boss, 44)
	var score := g.score
	g.use("bomb")
	g.tick(DT, true)
	expect(g.stage == S.WON and g.score == score and g.bombs == 1, "victory freezes scoring")


func wing_attack() -> void:
	var g := empty_game()
	g.stage = S.BOSS
	g.boss = g.spawn(K.OVERMIND)
	g.boss.age = 3
	g.boss.fire_at = INF
	g.reinforcements = 25
	g.volley_in = 0
	g.tick(DT, false)
	expect(g.charge > 0 and not g.target_at(g.boss.pos), "wing is exposed and eye protected")
	g.aim = g.target_point(g.boss)
	g.use("missile")
	for i in 30:
		g.tick(DT, false)
	expect(g.charge == 0 and g.boss.hp == g.boss.max_hp and g.score == 400, "missile interrupts volley")
	g.volley_in = 0
	g.tick(DT, false)
	var previous := g.hull
	g.tick_boss(3.5)
	expect(g.hull == previous - 2 and g.charge == 0, "unblocked strike")
	g.invulnerable = 0
	g.volley_in = 0
	g.tick(DT, false)
	g.use("shield")
	g.tick_boss(3.5)
	expect(g.hull == previous - 2 and g.energy < 100, "shield absorbs energy strike")


func pilot(index: int, hard: bool) -> void:
	# Track the oldest contact with a finite turn rate in both orientations.
	var g := Game.new(index + 1, hard)
	g.field = Vector2(360, 570) if index % 2 else Vector2(1200, 510)
	var visited := {}
	for i in 120 * 60:
		visited[g.stage] = true
		if g.stage == S.REFIT:
			g.refit(index % 3)
		elif g.stage == S.JUMP:
			g.aim = g.beacon
		elif not g.active():
			break
		elif not g.contacts.is_empty():
			# Clear close escorts before they collide, then fall back to shields.
			if g.hull <= 3 and g.bombs and g.contacts.size() >= 3:
				g.use("bomb")
				continue
			if g.hull <= 3 and g.energy >= 30.0 and not g.shield:
				g.use("shield")
			var enemy: Game.Contact = g.boss if g.boss else g.contacts[0]
			var point := g.target_point(enemy)
			g.aim = (g.aim * g.field).move_toward(point * g.field, DT * g.field.y * 1.5) / g.field
			if enemy == g.boss and i % 48 == 0:
				g.use("missile")
		g.tick(DT, true)
		if g.energy < 0 or g.energy > 100 or g.hull > g.max_hull or g.contacts.size() > 32:
			expect(false, "simulation bounds")
			break
	var tag := "seed=%d elite=%s" % [index + 1, hard]
	expect(g.stage == S.WON and g.hull > 0, "pilot clear " + tag)
	expect(visited.size() == 5 and g.kills >= 32 and g.score >= 10000, "full run " + tag)
	expect(g.elapsed > 35 and g.elapsed < 110, "pacing " + tag)
