extends "res://arcade.gd"

const Mission := preload("res://mission.gd")
const SPACE := preload("res://art/space.webp")
const PLANET := preload("res://art/planet.webp")
const GUN := preload("res://art/cannon.webp")
const ENEMIES := [
	preload("res://art/scout.webp"), preload("res://art/brute.webp"),
	preload("res://art/sentinel.webp"), preload("res://art/parasite.webp"),
	preload("res://art/overmind.webp"),
]
const SUPPLY_ICONS := [Icon.ROCKET, Icon.BUBBLE, Icon.SHIELD, Icon.HEALTH]
const SUPPLY_NAMES := ["MISSILES +3", "BUBBLES +2", "SHIELD FULL", "HULL +2"]
const SUPPLY_COLORS := [GOLD, VIOLET, CYAN, MINT]
const WEAPONS := ["missile", "bubble", "bomb", "shield"]
const WEAPON_KEYS := ["F", "G", "B", "E"]
const WEAPON_ICONS := [Icon.ROCKET, Icon.BUBBLE, Icon.BOMB, Icon.SHIELD]
const WEAPON_COLORS := [GOLD, VIOLET, RED, CYAN]

var run: Mission
var safe: Rect2
var field: Rect2
var unit := 1.0
var tall := false
var touch := false
var reduced := false
var particles: Array[Dictionary] = []
var notice := ""
var notice_time := 0.0
var notice_color := PAPER
var beam := 0.0
var beam_point := Vector2.ZERO
var damage_flash := 0.0
var nova := 0.0
var freeze := 0.0
var bubble_point := Vector2.ZERO
var flash_shield := 0.0
var clock := 0.0


func resize_field() -> void:
	tall = safe.size.x < safe.size.y * 1.1
	unit = minf(safe.size.x / (205 if tall else 405), safe.size.y / (310 if tall else 282))
	var top := (46 if tall else 39) * unit
	var bottom := (64 if tall else 46) * unit
	field = Rect2(safe.position + Vector2(safe.size.x * 0.03, top),
		Vector2(safe.size.x * 0.94, safe.size.y - top - bottom))
	if run:
		run.field = field.size


func reset_effects() -> void:
	particles.clear()
	beam = 0
	notice_time = 0
	damage_flash = 0
	nova = 0
	freeze = 0
	flash_shield = 0


func message(text: String, tint := PAPER, duration := 1.45) -> void:
	notice = text
	notice_color = tint
	notice_time = duration


func effects(event: String, pos: Vector2, value: int) -> void:
	match event:
		"pulse":
			beam_point = pos
			beam = 0.085
		"damage": damage_flash = 0.32
		"deflect": flash_shield = 0.25
		"hit", "burst", "supply":
			particles.append({"event": event, "pos": pos, "value": value, "age": 0.0})
		"nova": nova = 0.52
		"bubble":
			freeze = 0.5
			bubble_point = pos
		"jump": message("TRACK THE RING", CYAN, 2.5)
		"wave": message("WAVE 0%d" % (value + 1), GOLD)
		"boss": message("TARGET THE EYE", GOLD, 2.2)
		"rage": message("OVERMIND ENRAGED", RED)
		"volley": message("SHIELD BLOCK" if run.shield else "PLASMA STRIKE", CYAN if run.shield else RED)
		"recharging": message("SHIELD CHARGING", CYAN, 0.85)
		"empty": message("OUT OF AMMO", RED, 0.85)
		"no_target": message("NO TARGET", SLATE, 0.85)


func age_effects(dt: float) -> void:
	beam = maxf(beam - dt, 0)
	damage_flash = maxf(damage_flash - dt, 0)
	nova = maxf(nova - dt, 0)
	freeze = maxf(freeze - dt, 0)
	flash_shield = maxf(flash_shield - dt, 0)
	notice_time = maxf(notice_time - dt, 0)
	for i in range(particles.size() - 1, -1, -1):
		particles[i].age += dt
		if particles[i].age > (0.16 if particles[i].event == "hit" else 0.76):
			particles.remove_at(i)


func screen_point(point: Vector2) -> Vector2:
	return field.position + point * field.size


func draw_space() -> void:
	var pan := (run.aim - Mission.CENTER) * (0.0 if reduced else 0.04)
	var extent := SPACE.get_size() * maxf(size.x / SPACE.get_width(), size.y / SPACE.get_height()) * 1.05
	art(SPACE, centered(size * (Mission.CENTER - pan), extent))
	var jumping := run.stage == Mission.Stage.JUMP
	var approach := minf(run.lock / Mission.LOCK_TIME, 1.0)
	var span := field.size[field.size.min_axis_index()] * (0.34 + 0.11 * run.wave + 1.84 * approach)
	var center := screen_point(Vector2(0.76, 0.24) - pan * 2.0)
	center = center.lerp(screen_point(Vector2(0.5, 0.4)), approach)
	art(PLANET, centered(center, Vector2(span, span * 0.49)), Color(1, 1, 1, 0.62 if jumping else 0.44))
	if reduced:
		return
	var warp := 1.0 + run.lock * 1.4 if jumping else 1.0
	var time := run.elapsed + (run.lock * 4 if jumping else 0.0)
	for i in 88:
		var ray := Vector2.from_angle(i * 23.91)
		var t := fposmod(i * 0.311 + time * (0.12 + 0.015 * (i % 7)), 1.0)
		var a := size * (Mission.CENTER - pan * 3.0 + ray * (t * t * 0.72))
		var b := a + ray * unit * t * (12.0 * warp if jumping else 2.5)
		stroke(a, b, Color(CYAN if jumping else SLATE, t * 0.8), unit * (0.55 + 0.2 * (i % 3)))


func draw_contact(actor: Mission.Contact, span: float) -> void:
	var point := screen_point(actor.pos)
	var width := span * actor.size_factor()
	if actor.kind >= Mission.Kind.MISSILES:
		var type := actor.kind - Mission.Kind.MISSILES
		var color: Color = SUPPLY_COLORS[type]
		var radius := maxf(8 * unit, width * 0.5)
		if actor.duration - actor.age < 1.25 and not reduced:
			color.a = 0.75 + sin(clock * 18.0) * 0.25
		ring(point, radius * 0.55, Color(INK, 0.9), radius)
		ring(point, radius, color, unit)
		ring(point, radius * 1.2, Color(color, 0.35), unit * 0.6)
		stamp(SUPPLY_ICONS[type], point, radius / 8.0, color)
		return
	var tex: Texture2D = ENEMIES[actor.kind]
	var extent := Vector2(width, width * tex.get_height() / tex.get_width())
	var tint := Color.WHITE
	if actor.flash > 0:
		tint = Color(2.1, 1.75, 1.5) if not reduced else Color(1.4, 1.3, 1.3)
	if actor.kind == Mission.Kind.PARASITE:
		ring(point, width * 0.64, Color(RED, 0.65), unit)
	art(tex, centered(point, extent), tint)
	if actor == run.boss:
		point = screen_point(run.target_point(actor))
		if run.charge > 0.0:
			var eye := screen_point(actor.pos) - Vector2(0, width * 0.06)
			stroke(eye, point, Color(CYAN, 0.68), unit * 1.4)
			ring(eye, width * 0.044, Color(INK, 0.92), width * 0.09)
			stamp(Icon.SHIELD, eye, width * 0.009, CYAN)
			var radius := width * 0.106
			ring(point, radius, INK, unit * 4)
			ring(point, radius, GOLD, unit)
			ring(point, radius, RED, unit * 3.0, run.charge / (2.6 if run.elite else 3.3))
			stamp(Icon.TARGET, point, radius * 0.118, GOLD)
			var hp := float(run.emitter_hp) / (7 if run.elite else 5)
			meter(centered(point - Vector2(0, radius + 4 * unit), Vector2(radius * 1.8, 2 * unit)), hp, GOLD)
			return
		var color := RED if run.boss_phase else GOLD
		ring(point, width * 0.09, Color(color, 0.72), unit)
		if actor.fire_at - actor.age < 0.65:
			ring(point, width * (0.09 + 0.1 * (actor.fire_at - actor.age)), RED, unit * 1.4)
		return
	if actor.hp < actor.max_hp:
		var head := point - Vector2(0, extent.y * 0.53 + 2 * unit)
		meter(centered(head, Vector2(width * 0.62, 1.65 * unit)), float(actor.hp) / actor.max_hp, GOLD)
	if actor.incoming() > 0.74 or actor.fire_at - actor.age < 0.65:
		var remaining := minf(actor.duration, actor.fire_at) - actor.age
		ring(point, width * 0.58, RED, unit, minf(1.0, remaining))
		stamp(Icon.FLASH, point + Vector2(width * 0.55, -width * 0.36), unit, RED)


func draw_bursts(span: float) -> void:
	for part in particles:
		var point := screen_point(part.pos)
		var hit: bool = part.event == "hit"
		var pickup: bool = part.event == "supply"
		var t: float = part.age / (0.16 if hit else 0.76)
		var color := CYAN if hit else GOLD
		if pickup:
			color = SUPPLY_COLORS[part.value - Mission.Kind.MISSILES]
		var radius := span * (0.038 if hit else 0.16) * sqrt(t)
		if not reduced:
			if t < 0.52:
				ring(point, radius, Color(color, 1.0 - t * 1.9), unit * (1 if hit else 2))
			for i in (5 if hit else 14):
				var spot := point + Vector2.from_angle(i * 2.4) * radius * (0.5 + 0.08 * (i % 9))
				var px := unit * (1 + i % 3) * (1.0 - t)
				box(centered(spot, Vector2.ONE * px), Color(color if i % 2 else PAPER, 1.0 - t))
		if not hit and part.value > 0:
			var text: String = SUPPLY_NAMES[part.value - Mission.Kind.MISSILES] if pickup else "+%d" % part.value
			var px := unit * 0.92
			var margin := px * text.length() * 4.0
			point.x = clampf(point.x, safe.position.x + margin, safe.end.x - margin)
			point.y -= unit * (8 + 14 * t)
			var alpha := minf(1.0, (1.0 - t) * 4.0)
			label(text, point + Vector2(0, px), px, Color(INK, alpha), true)
			label(text, point, px, Color(color, alpha), true)


func draw_cannons() -> void:
	var width := minf(size.x * (0.31 if tall else 0.235), size.y * 0.415)
	var kick := beam * unit * 44 if not reduced else 0.0
	var span := Vector2(width, width / 1.5)
	var dest := screen_point(beam_point)
	for sign_side in [-1, 1]:
		var right: bool = sign_side == 1
		var bottom := safe.end.y - unit * 39 if tall else size.y
		var pos := Vector2(size.x - width if right else 0.0, bottom - span.y + kick)
		if not reduced:
			pos += (run.aim - Mission.CENTER) * Vector2(width * 0.065, width * 0.048)
			pos.x += sign_side * width * 0.035
			pos.y += width * 0.04
		var muzzle := pos + span * Vector2(0.053 if right else 0.947, 0.073)
		if beam > 0:
			var strength := beam / 0.085
			stroke(muzzle, dest, Color(CYAN, 0.24 * strength), unit * 4.0)
			stroke(muzzle, dest, Color(CYAN, strength), unit * 1.55)
			stroke(muzzle, dest, Color(PAPER, strength), unit * 0.72)
		art(GUN, Rect2(pos, span), Color.WHITE, not right)
		if beam > 0:
			stamp(Icon.STAR, muzzle, unit * (0.7 + beam * 9), CYAN)
			stamp(Icon.STAR, muzzle, unit * 0.66, PAPER)


func draw_reticle() -> void:
	var point := screen_point(run.aim)
	var locked := run.target_at(run.aim) != null
	var color := GOLD if locked else CYAN
	var radius := unit * (6.5 if locked else 8.0)
	ring(point, radius, Color(INK, 0.8), unit * 1.8)
	ring(point, radius, color, unit * 0.75)
	for i in 4:
		var direction := Vector2.from_angle(i * PI * 0.5)
		var a := point + direction * (radius - 2 * unit)
		var b := point + direction * (radius + 3 * unit)
		stroke(a, b, INK, unit * 2)
		stroke(a, b, PAPER, unit)
	box(centered(point, Vector2.ONE * unit * 1.4), PAPER)


func draw_jump(span: float) -> void:
	var point := screen_point(run.beacon)
	var radius := span * 0.145
	var color := MINT if run.locked else GOLD
	ring(point, radius, Color(INK, 0.9), 4 * unit)
	ring(point, radius, color, unit * 0.9)
	ring(point, radius, color, 3 * unit, run.lock / Mission.LOCK_TIME)
	stamp(Icon.TARGET, point, unit * 1.25, color)
	var y := minf(point.y + radius + unit * 12, field.end.y - unit * 13)
	var x := clampf(point.x, safe.position.x + 60 * unit, safe.end.x - 60 * unit)
	plate(centered(Vector2(x, y), Vector2(114, 16) * unit), unit, INK)
	label("LOCKED" if run.locked else "AIM INSIDE RING", Vector2(x, y), unit, color, true)


func draw_field() -> void:
	draw_space()
	var span := minf(field.size.x, field.size.y)
	# Far contacts first, then hostile projectiles and supplies.
	var visible_actors := run.contacts.duplicate()
	visible_actors.sort_custom(func(a, b): return a.depth > b.depth)
	for actor in visible_actors:
		draw_contact(actor, span)
	for rocket in run.rockets:
		var point := screen_point(rocket.pos)
		stroke(point, point + Vector2(0, 12 * unit), ORANGE, 3 * unit)
		stamp(Icon.ROCKET, point, unit * 1.25, PAPER)
	if run.slow > 0:
		box(Rect2(Vector2.ZERO, size), Color(VIOLET, 0.11))
	if run.shield or flash_shield > 0:
		var glow := 0.08 + flash_shield * 0.48
		box(Rect2(Vector2.ZERO, size), Color(CYAN, glow))
		for i in 2:
			box(Rect2((size.x - 3 * unit) * i, 0, 3 * unit, size.y), CYAN)
	draw_cannons()
	if run.parasite_time > 0:
		art(ENEMIES[3], centered(field.get_center(), Vector2.ONE * span * 0.33))
	if nova > 0.0:
		if not reduced:
			ring(field.get_center(), (1.0 - nova / 0.52) * size.length() * 0.5, Color(CYAN, nova * 1.9), unit * 5)
		box(Rect2(Vector2.ZERO, size), Color(CYAN, nova * (0.18 if reduced else 0.54)))
	if freeze > 0:
		ring(screen_point(bubble_point), span * 0.31 * (1.0 - freeze * 2), Color(VIOLET, freeze * 1.8), unit * 2)
	draw_bursts(span)
	if damage_flash > 0.0:
		box(Rect2(Vector2.ZERO, size), Color(RED, damage_flash * (0.32 if reduced else 0.8)))
	if run.stage == Mission.Stage.JUMP:
		draw_jump(span)
	draw_reticle()
	draw_status()
	draw_weapons()
	draw_notice()


func draw_notice() -> void:
	var caption := notice if notice_time > 0.0 else ""
	var tint := notice_color
	if run.parasite_time > 0:
		caption = "FIRE TO PURGE"
		tint = RED
	elif run.charge > 0:
		caption = "BLAST THE RING OR SHIELD"
		tint = GOLD
	elif caption.is_empty() and run.slow > 0:
		caption = "TIME SLOW  %d" % ceili(run.slow)
		tint = VIOLET
	elif caption.is_empty() and run.elapsed < 4.5 and run.shots == 0:
		caption = "HOLD AND DRAG TO FIRE" if touch else "HOLD CLICK TO FIRE"
		tint = CYAN
	if caption.is_empty():
		return
	var center := Vector2(field.get_center().x, field.end.y - 8 * unit)
	var px := minf(unit, safe.size.x * 0.83 / (caption.length() * 6.0))
	plate(centered(center, Vector2(caption.length() * 6 + 14, 15) * px), px, Color(INK, 0.92))
	label(caption, center, px, tint)


func draw_status() -> void:
	var u := unit
	var left := safe.position.x + 8 * u
	var y := safe.position.y + 14 * u
	var right := safe.end.x - u * 8
	var mid := safe.get_center().x
	var px := u * (0.94 if tall else 1.05)
	var height := 30 if tall else 33
	box(Rect2(0, 0, size.x, safe.position.y + u * height), Color(INK, 0.84))
	var bar_width := u * (58 if tall else 86)
	stamp(Icon.HEALTH, Vector2(left + 5 * px, y - 2 * u), px, RED)
	stamp(Icon.SHIELD, Vector2(left + 5 * px, y + 9 * u), 0.72 * px, CYAN)
	var start := left + 14 * u
	for i in run.max_hull:
		var step := (bar_width - 14 * u) / run.max_hull
		var tint := (RED if run.hull <= 2 else ORANGE) if i < run.hull else Color("3d2a51")
		box(Rect2(start + step * i, y - 5 * u, step - 0.85 * u, u * 5.8), tint)
	meter(Rect2(start, y + 7 * u, bar_width - 14 * u, 3.5 * u), run.energy / 100, CYAN)
	icon_button("pause", Icon.PAUSE, Vector2(right - 10 * u, y + 1.5 * u), u * 24)
	var score_end := right - u * 28
	label("%06d" % run.score, Vector2(score_end, y - 2 * u), px, PAPER, true, 1)
	var combo := run.multiplier()
	if combo > 1:
		label("X%d" % combo, Vector2(score_end, y + 8.5 * u), px * 0.84, GOLD, true, 1)
		meter(Rect2(score_end - px * 47, y + 7 * u, px * 26, px * 2.4), run.chain_time / 3.4, GOLD)
	else:
		label("SCORE", Vector2(score_end, y + 8 * u), px * 0.82, SLATE, false, 1)
	var title := "WAVE 0%d" % (run.wave + 1)
	var ratio: float = float(run.resolved) / Mission.WAVES[run.wave]
	var color := GOLD
	if run.boss:
		title = "OVERMIND"
		ratio = float(run.boss.hp) / run.boss.max_hp
		color = RED
	elif run.stage == Mission.Stage.JUMP:
		title = "PLANETFALL"
		ratio = run.lock / Mission.LOCK_TIME
		color = CYAN
	var center := Vector2(mid, y - 2 * u)
	if tall:
		center.y = y + 23 * u
		label(title, center - Vector2(5 * u, 0), px * 0.84, color, true, 1)
		meter(Rect2(mid + u * 3, center.y - 1.5 * u, 60 * u, u * 3), ratio, color)
	else:
		label(title, center, px, color, true)
		meter(centered(center + Vector2(0, 10.5 * u), Vector2(104, 3.2) * u), ratio, color)


func draw_weapons() -> void:
	var u := unit
	var pad := Vector2(45, 35) * u if tall else Vector2(52, 33) * u
	var gap := u * 3
	var mid := safe.get_center().x
	var y := safe.end.y - pad.y / 2 - u * 6
	if tall:
		box(Rect2(0, safe.end.y - u * 42, size.x, size.y - safe.end.y + u * 42), INK)
	var reserves := [str(run.missiles), str(run.bubbles), str(run.bombs), "ON" if run.shield else "OFF"]
	for i in 4:
		var id: String = WEAPONS[i]
		var center := Vector2(mid + (i - 1.5) * (pad.x + gap), y)
		var area := centered(center, pad)
		var active := run.stage != Mission.Stage.JUMP
		if active:
			buttons[id] = area
		var available: bool = active and reserves[i] != "0"
		var color: Color = WEAPON_COLORS[i] if available else Color("766d90")
		var lit: bool = (hot(id) and active) or (i == 3 and run.shield)
		frame(area, u, color if lit else Color("625b94"), Color("25204a") if lit else Color("100c2a"))
		stamp(WEAPON_ICONS[i], center + Vector2(-11 if i == 3 else -9, -5) * u, u * 1.1, color)
		label(reserves[i], center + Vector2(9, -5) * u, u * (0.79 if i == 3 else 1.05), PAPER if available else SLATE, true)
		var caption: String = ["MISSILE", "BUBBLE", "NOVA", "SHIELD"][i]
		if not touch and not tall:
			caption = WEAPON_KEYS[i] + " " + caption
		label(caption, center + Vector2(0, 8) * u, u * (0.81 if tall or touch else 0.78), color)
