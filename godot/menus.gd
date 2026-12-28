extends "res://battle.gd"

const POSTER := preload("res://art/launch.webp")
const TITLE := preload("res://art/title.png")
enum Mode { TITLE, PLAY, PAUSED, GUIDE, OPTIONS, REFIT, RESULT }
var mode := Mode.TITLE
var previous := Mode.TITLE
var best := 0
var record := false
var muted := false
var music_enabled := true
var sfx_enabled := true
var fullscreen_available := false
var share_state := ""
var sharing_available := false
var veteran_unlocked := false
var veteran := false


func _draw() -> void:
	buttons.clear()
	if size.x <= 1 or size.y <= 1 or not safe.has_area():
		return
	if mode == Mode.TITLE:
		landing()
		return
	if run:
		draw_field()
		if mode == Mode.PLAY:
			return
	else:
		poster()
	box(Rect2(Vector2.ZERO, size), Color(INK, 0.74))
	buttons.clear()
	var center := safe.get_center()
	var px := minf(safe.size.x / 240, safe.size.y / 232)
	var extent := Vector2(220, 210)
	match mode:
		Mode.PAUSED: extent.y = 186
		Mode.OPTIONS: extent.y = 192
		Mode.GUIDE: extent.y = 220
	frame(centered(center, extent * px), px, Color("8983dc"), Color("100d31"))
	if mode in [Mode.OPTIONS, Mode.GUIDE]:
		icon_button("back", Icon.CLOSE, center + Vector2(91, -extent.y / 2 + 18) * px, 23 * px, SLATE)
	match mode:
		Mode.PAUSED: pause_menu(center, px)
		Mode.GUIDE: guide(center, px)
		Mode.OPTIONS: settings(center, px)
		Mode.REFIT: refit(center, px)
		Mode.RESULT: results(center, px)


func poster() -> void:
	var portrait := size.x < size.y * 1.07
	var span: Vector2
	var origin := Vector2.ZERO
	box(Rect2(Vector2.ZERO, size), Color("06031c"))
	if portrait:
		var width := minf(size.x * 1.58, size.y * 1.07)
		span = Vector2(width, minf(width * 0.563, safe.size.y * 0.54))
		origin.x = size.x - span.x
		origin.y = safe.position.y
	else:
		span = Vector2(size.x, clampf(size.y, size.x * 0.56, size.x * 0.71))
		origin.y = (size.y - span.y) * 0.5
	art(POSTER, Rect2(origin, span))
	if portrait or span.y < size.y:
		var fade := span.y * (0.34 if portrait else 0.14)
		for i in 64:
			var alpha := float(i) / 63
			var band := fade / 64
			var y := origin.y + span.y - fade + i * band
			box(Rect2(0, y, size.x, band), Color("06031c", alpha))
			if not portrait or origin.y > 0:
				box(Rect2(0, origin.y + band * (63 - i), size.x, band), Color("06031c", alpha))
	var t := 0.0 if reduced else clock
	for i in 27:
		var p := Vector2(fposmod(i * 0.369 + 0.07, 1.0), fposmod(i * 0.273 + 0.21, 1.0)) * size
		var intensity := maxf(0, 0.55 + 0.45 * sin(t * 1.8 + i * 19.7))
		var px := unit * (0.15 + intensity * 0.36)
		if i % 5 == 0:
			stamp(Icon.STAR, p, px, Color(PAPER, intensity))
		else:
			box(centered(p, Vector2.ONE * unit), Color(SLATE, intensity))


func landing() -> void:
	poster()
	var portrait := size.x < size.y * 1.07
	var w := safe.size.x
	var h := safe.size.y
	var px := minf(w / 464, h / 242) if not portrait else minf(w / 215, h / 356)
	var x := safe.position.x + w * 0.235 if not portrait else safe.get_center().x
	var y := safe.position.y + h * (0.35 if not portrait else 0.515)
	if not reduced:
		y += sin(clock * 1.7) * px * 0.62
	var logo_scale := px * (0.97 if not portrait else 0.93)
	art(TITLE, centered(Vector2(x, y), TITLE.get_size() * logo_scale))
	var base := safe.position.y + h * (0.61 if not portrait else 0.71)
	var slot := Vector2(128 if not portrait else 145, 24 if not portrait else 27) * px
	var dy := slot.y + 8.0 * px
	button("start", "PLAY ELITE" if veteran else "START GAME", Vector2(x, base), slot, true, Icon.PLAY)
	button("guide", "HOW TO PLAY", Vector2(x, base + dy), slot, false, Icon.PAD)
	var score_y := base + dy + px * 29
	var score := "%06d" % best
	var small := px * 0.88
	stamp(Icon.TROPHY, Vector2(x - 47 * small, score_y), small * 1.28, GOLD)
	label("BEST", Vector2(x - 19 * small, score_y), small, SLATE, true)
	label(score, Vector2(x + 26 * small, score_y), small, PAPER, true)
	var side := maxf(px * 18.0, minf(w, h) * (0.11 if portrait else 0.079))
	var corner := safe.end.x - side * 1.05
	var top := safe.position.y + side * 1.05
	icon_button("mute", Icon.MUTE if muted else Icon.SOUND, Vector2(corner - side * 1.28, top), side)
	icon_button("options", Icon.GEAR, Vector2(corner, top), side)


func pause_menu(center: Vector2, px: float) -> void:
	label("PAUSED", center - Vector2(0, 66 * px), px * 2.5, GOLD, true)
	var span := Vector2(165, 25) * px
	button("resume", "RESUME", center - Vector2(0, 29 * px), span, true, Icon.PLAY)
	button("guide", "HOW TO PLAY", center + Vector2(0, 2 * px), span, false, Icon.PAD)
	button("options", "SETTINGS", center + Vector2(0, 33 * px), span, false, Icon.GEAR)
	button("quit", "END RUN", center + Vector2(0, 64 * px), span)


func guide(center: Vector2, px: float) -> void:
	label("HOW TO PLAY", center - Vector2(0, 89 * px), px * 1.62, GOLD, true)
	var lines := ["DRAG TO AIM AND FIRE." if touch else "HOLD CLICK OR SPACE TO FIRE.",
		"TAP THE WEAPON BAR TO USE IT." if touch else "MOVE MOUSE OR ARROWS TO AIM.",
		"SHOOT ORBS FOR SUPPLIES."]
	for i in lines.size():
		label(lines[i], center + Vector2(0, -67 + i * 11) * px, px * 0.96, PAPER)
	var descriptions := ["HOMING MISSILE", "BLAST AND SLOW TIME", "CLEAR THE SCREEN", "TOGGLE SHIELD"]
	for i in 4:
		var pos := center + Vector2(-79, -25 + i * 17) * px
		stamp(WEAPON_ICONS[i], pos, px * 1.08, WEAPON_COLORS[i])
		if not touch:
			label(WEAPON_KEYS[i], pos + Vector2(18, 0) * px, px, WEAPON_COLORS[i], true)
		var gap := 19 if touch else 33
		label(descriptions[i], pos + Vector2(gap, 0) * px, px, PAPER, false, -1)
	label("SURVIVE 3 WAVES. TRACK THE RING.", center + Vector2(0, 47) * px, px * 0.92, CYAN)
	label("DESTROY THE OVERMIND.", center + Vector2(0, 59) * px, px * 0.92, CYAN)
	button("go", "RESUME" if run else "START GAME", center + Vector2(0, 85) * px, Vector2(158, 25) * px, true, Icon.PLAY)


func settings(center: Vector2, px: float) -> void:
	label("SETTINGS", center - Vector2(0, 74 * px), px * 1.95, GOLD, true)
	var options := {"mute": ["AUDIO", not muted], "music": ["MUSIC", music_enabled],
		"effects": ["SOUND FX", sfx_enabled], "reduce": ["REDUCE MOTION", reduced]}
	if fullscreen_available:
		options["fullscreen"] = ["FULLSCREEN", null]
	if veteran_unlocked and not run:
		options["veteran"] = ["ELITE MODE", veteran]
	var y := -44.0
	for key in options:
		var row: Array = options[key]
		var pos := center + Vector2(0, y) * px
		var area := centered(pos, Vector2(186, 20) * px)
		buttons[key] = area
		frame(area, px * 0.76, CYAN if hot(key) else Color("514f84"), Color("211e48") if hot(key) else Color("161339"))
		label(row[0], pos - Vector2(83 * px, 0), px * 1.02, PAPER, false, -1)
		if row[1] == null:
			stamp(Icon.FULL, pos + Vector2(72, 0) * px, px, CYAN)
		else:
			label("ON" if row[1] else "OFF", pos + Vector2(82, 0) * px, px, MINT if row[1] else SLATE, true, 1)
		y += 24.0


func refit(center: Vector2, px: float) -> void:
	label("WAVE %d CLEAR" % (run.wave + 1), center - Vector2(0, 80 * px), px * 1.76, GOLD, true)
	label("CHOOSE AN UPGRADE", center - Vector2(0, 59 * px), px, SLATE)
	var titles := ["RAPID FIRE", "REINFORCE", "RESUPPLY"]
	var detail := ["30% FASTER CANNON", "+2 MAX HULL AND REPAIR", "+AMMO AND FASTER RECHARGE"]
	var icons := [Icon.FLASH, Icon.HEALTH, Icon.BOMB]
	for i in 3:
		var id := "upgrade%d" % i
		var pos := center + Vector2(0, -23 + i * 46) * px
		var area := centered(pos, Vector2(194, 39) * px)
		buttons[id] = area
		var color: Color = [GOLD, MINT, VIOLET][i]
		frame(area, px, color if hot(id) else Color("625a99"), Color("2b2452") if hot(id) else Color("19153a"))
		stamp(icons[i], pos - Vector2(76 * px, 0), px * 1.6, color)
		label(titles[i], pos + Vector2(-55, -6) * px, px * 1.15, color, true, -1)
		label(detail[i], pos + Vector2(-55, 7) * px, px * 0.9, PAPER, false, -1)


func results(center: Vector2, px: float) -> void:
	var won := run.stage == Mission.Stage.WON
	var heading := "SECTOR CLEAR" if won else "HULL BREACH"
	label(heading, center - Vector2(0, 81 * px), px * 1.82, GOLD if won else RED, true)
	label("%06d" % run.score, center + Vector2(0, -50) * px, px * 2.6, PAPER, true)
	var caption := "NEW HIGH SCORE" if record else "BEST  %06d" % best
	label(caption, center + Vector2(0, -29) * px, px, GOLD)
	var rate := roundi(run.hits * 100.0 / maxi(1, run.shots))
	label("%d KILLS   %d%% ACCURACY" % [run.kills, rate], center + Vector2(0, -10) * px, px, SLATE)
	var detail := "ELITE UNLOCKED IN SETTINGS" if won and not veteran else "BEST CHAIN  %d" % run.best_chain
	label(detail, center + Vector2(0, 3) * px, px, CYAN)
	var span := Vector2(165, 23) * px
	button("retry", "PLAY AGAIN", center + Vector2(0, 28) * px, span, true, Icon.PLAY)
	if sharing_available:
		button("share", "SHARE SCORE" if share_state == "" else share_state, center + Vector2(0, 57) * px, span, false, Icon.SHARE)
	button("quit", "MAIN MENU", center + Vector2(0, 86 if sharing_available else 60) * px, span)
