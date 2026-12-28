extends Control
## Shared bitmap lettering, pixel borders and hit regions. Text and art use the
## same layout coordinates as input, including on high-density touch screens.

const LETTERS := preload("res://art/letters.png")
const ICONS := preload("res://art/icons.png")
const INK := Color("080622")
const PAPER := Color("fffaff")
const SLATE := Color("bdc4f9")
const CYAN := Color("5ef6ff")
const GOLD := Color("ffcf40")
const ORANGE := Color("ff7725")
const RED := Color("ff526d")
const MINT := Color("6fffbe")
const VIOLET := Color("bd8bff")
enum Icon { PLAY, PAD, TROPHY, SOUND, MUTE, GEAR, FULL, CLOSE, PAUSE, ROCKET, BOMB,
	SHIELD, BUBBLE, SHARE, HEALTH, CHECK, STAR, FLASH, TARGET, SEARCH }

var buttons: Dictionary[String, Rect2] = {}
var hover := ""
var focus := ""
var pressed := ""
var mouse := Vector2(-100, -100)


func box(rect: Rect2, color: Color) -> void:
	draw_rect(rect, color)


func stroke(a: Vector2, b: Vector2, color: Color, weight: float) -> void:
	draw_line(a, b, color, weight)


func ring(center: Vector2, radius: float, color: Color, weight: float, fraction := 1.0) -> void:
	if fraction > 0.0:
		draw_arc(center, radius, -PI / 2, TAU * fraction - PI / 2, 56, color, weight)


func art(texture: Texture2D, rect: Rect2, tint := Color.WHITE, mirror := false) -> void:
	if mirror:
		# Negative draw width flips the UVs inside the same destination.
		rect.size.x = -rect.size.x
	draw_texture_rect(texture, rect, false, tint)


func glyph(texture: Texture2D, dest: Rect2, region: Rect2, tint: Color) -> void:
	draw_texture_rect_region(texture, dest, region, tint)


func stamp(id: int, center: Vector2, px: float, tint := PAPER) -> void:
	var area := Vector2(16, 20)
	var src := Vector2(id % 8, floori(id / 8.0)) * area
	glyph(ICONS, centered(center, area * px), Rect2(src, area), tint)


func centered(center: Vector2, span: Vector2) -> Rect2:
	return Rect2(center - span * 0.5, span)


func label(text: String, center: Vector2, px: float, color := PAPER, bold := false, align := 0) -> void:
	var face := 7 if bold else 5
	var width := (face + 1.0) * px
	var pos := center - Vector2((text.length() * width - px) * (align + 1) / 2.0, 3.5 * px)
	for i in text.length():
		var code := text.unicode_at(i) - 32
		if code > 0 and code < 96:
			var src := Vector2(code % 16 * 8, floori(code / 16.0) * 8 + (48 if bold else 0))
			var span := Vector2(face, 7)
			glyph(LETTERS, Rect2(pos.round(), (span * px).round()), Rect2(src, span), color)
		pos.x += width


func plate(rect: Rect2, px: float, color: Color) -> void:
	# Three non-overlapping strips keep translucent corners clean.
	var d := minf(px * 2, minf(rect.size.x, rect.size.y) * 0.24)
	box(Rect2(rect.position + Vector2(0, d), rect.size - Vector2(0, 2 * d)), color)
	box(Rect2(rect.position + Vector2(d, 0), Vector2(rect.size.x - 2 * d, d)), color)
	box(Rect2(rect.position.x + d, rect.end.y - d, rect.size.x - 2 * d, d), color)


func frame(rect: Rect2, px: float, border: Color, fill: Color) -> void:
	plate(rect.grow(px), px, INK)
	plate(rect, px, border)
	plate(rect.grow(-px), px * 0.68, fill)


func find_button(point: Vector2, padding := 0.0) -> String:
	var result := ""
	var best := INF
	for id in buttons:
		var rect := buttons[id]
		if rect.has_point(point):
			return id
		if padding > 0.0 and rect.grow(padding).has_point(point):
			var dist := point.distance_to(rect.get_center())
			if dist < best:
				best = dist
				result = id
	return result


func hot(id: String) -> bool:
	return hover == id or focus == id or pressed == id


func icon_button(id: String, icon: int, center: Vector2, side: float, tint := PAPER) -> void:
	var rect := centered(center, Vector2.ONE * side)
	var px := side / 21
	buttons[id] = rect
	frame(rect, px, CYAN if hot(id) else Color("7775b5"), Color("292553") if hot(id) else Color("100e31"))
	stamp(icon, center + Vector2(0, px if pressed == id else 0), px, CYAN if hot(id) else tint)


func button(id: String, caption: String, center: Vector2, span: Vector2, primary := false, icon := -1) -> void:
	var px := span.y / 22
	var active := hot(id)
	var rect := centered(center, span)
	buttons[id] = rect
	if pressed == id:
		rect.position.y += 2 * px
	plate(Rect2(rect.position + Vector2(0, px * 1.7), span).grow(px), px * 1.4, INK)
	plate(Rect2(rect.position + Vector2(0, px * 1.7), span), px, Color("bb4021") if primary else Color("342b6c"))
	if primary:
		frame(rect, px, PAPER if active else Color("ffef9a"), Color("ffdf52") if active else GOLD)
		box(Rect2(rect.position + Vector2(px, span.y * 0.63), Vector2(span.x - 2 * px, span.y * 0.37 - px * 2)), Color("ffb32b"))
		box(Rect2(rect.position + Vector2(2 * px, span.y - 2 * px), Vector2(span.x - 4 * px, px)), ORANGE)
	else:
		frame(rect, px, CYAN if active else Color("8a89d1"), Color("272253") if active else Color("141033"))
	var ink := INK if primary else (CYAN if active else PAPER)
	var scale_px := minf(px * (1.03 if primary else 0.91), span.x * 0.84 / ((caption.length() * 8) + (23 if icon >= 0 else 0)))
	var offset := 0.0
	if icon >= 0:
		offset = scale_px * 10.5
		var icon_x := -caption.length() * 4 * scale_px - scale_px * 3
		stamp(icon, rect.get_center() + Vector2(icon_x, 0), scale_px, ink)
	label(caption, rect.get_center() + Vector2(offset, 0), scale_px, ink, true)


func meter(rect: Rect2, progress: float, color: Color) -> void:
	box(rect.grow(1), INK)
	box(rect, Color("322e5e"))
	if progress > 0.0:
		box(Rect2(rect.position, Vector2(rect.size.x * clampf(progress, 0.0, 1.0), rect.size.y)), color)
