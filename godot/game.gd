extends "res://menus.gd"

const Audio := preload("res://sound.gd")
const STEP := 1.0 / 60
const SAVE := "user://pilot.cfg"
var audio: Audio
var accumulator := 0.0
var keyboard_firing := false
var pointer := -1
var held_button := -1
var platform
var profile := ConfigFile.new()
var writable := true


func _ready() -> void:
	audio = Audio.new()
	add_child(audio)
	writable = not OS.get_cmdline_user_args().has("--test")
	if writable:
		profile.load(SAVE)
	muted = bool(profile.get_value("audio", "muted", false))
	music_enabled = bool(profile.get_value("audio", "music", true))
	sfx_enabled = bool(profile.get_value("audio", "effects", true))
	veteran_unlocked = bool(profile.get_value("pilot", "elite", false))
	if OS.has_feature("web"):
		platform = JavaScriptBridge.get_interface("hyperJump")
		if platform:
			sharing_available = true
			fullscreen_available = platform.canExpand()
			reduced = platform.lowMotion()
	touch = DisplayServer.is_touchscreen_available()
	reduced = bool(profile.get_value("display", "reduce", reduced))
	load_score()
	resized.connect(layout)
	layout()
	sync_audio()


func load_score() -> void:
	best = maxi(0, int(profile.get_value("pilot", "hard" if veteran else "best", 0)))


func save_profile() -> void:
	profile.set_value("audio", "muted", muted)
	profile.set_value("audio", "music", music_enabled)
	profile.set_value("audio", "effects", sfx_enabled)
	profile.set_value("display", "reduce", reduced)
	profile.set_value("pilot", "elite", veteran_unlocked)
	profile.set_value("pilot", "hard" if veteran else "best", best)
	if writable:
		profile.save(SAVE)


func layout() -> void:
	safe = Rect2(Vector2.ZERO, size)
	if platform:
		var inset = platform.safeArea(size.x, size.y)
		safe = safe.grow_individual(-inset[0], -inset[1], -inset[2], -inset[3])
	resize_field()
	buttons.clear()
	queue_redraw()


func sync_audio() -> void:
	var playing := mode == Mode.PLAY and not muted
	audio.playback(playing and music_enabled, playing and sfx_enabled)


func change(next: Mode) -> void:
	mode = next
	held_button = -1
	pointer = -1
	keyboard_firing = false
	accumulator = 0
	pressed = ""
	hover = ""
	focus = ""
	buttons.clear()
	sync_audio()
	queue_redraw()


func open_run() -> void:
	reset_effects()
	record = false
	share_state = ""
	run = Mission.new(randi(), veteran)
	run.field = field.size
	run.effect.connect(on_event)
	change(Mode.PLAY)
	message("WAVE 01", GOLD, 1.25)


func on_event(event: String, pos: Vector2, value: int) -> void:
	effects(event, pos, value)
	audio.cue(event)


func sync_stage() -> void:
	if mode != Mode.PLAY or run.active():
		return
	if run.stage == Mission.Stage.REFIT:
		change(Mode.REFIT)
		return
	record = run.score > best
	best = maxi(best, run.score)
	if run.stage == Mission.Stage.WON:
		veteran_unlocked = true
	save_profile()
	change(Mode.RESULT)


func activate(id: String) -> void:
	match id:
		"start", "retry": open_run()
		"go":
			if run:
				change(Mode.PLAY)
			else:
				open_run()
		"pause": change(Mode.PAUSED)
		"resume": change(Mode.PLAY)
		"guide", "options":
			previous = mode
			change(Mode.GUIDE if id == "guide" else Mode.OPTIONS)
		"quit":
			run = null
			change(Mode.TITLE)
		"back": change(previous)
		"mute", "music", "effects", "reduce", "veteran":
			match id:
				"mute": muted = not muted
				"music": music_enabled = not music_enabled
				"effects": sfx_enabled = not sfx_enabled
				"reduce": reduced = not reduced
				"veteran":
					veteran = not veteran
					load_score()
			sync_audio()
			save_profile()
		"fullscreen":
			if platform:
				platform.expand()
		"share":
			if platform:
				platform.shareScore(run.score, run.stage == Mission.Stage.WON, veteran)
		"upgrade0", "upgrade1", "upgrade2":
			run.refit(id.right(1).to_int())
			change(Mode.PLAY)
		"missile", "bubble", "bomb", "shield":
			if mode == Mode.PLAY:
				run.use(id)
				sync_stage()
	queue_redraw()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		if mode == Mode.PLAY:
			change(Mode.PAUSED)
	elif what == NOTIFICATION_WM_MOUSE_EXIT:
		hover = ""
		if pointer == -2:
			pointer = -1
		if held_button == -2:
			held_button = -1
			pressed = ""


func move_focus(direction: int) -> void:
	var ids := buttons.keys()
	if ids.is_empty():
		return
	var index := ids.find(focus)
	if index == -1:
		index = -1 if direction == 1 else 0
	focus = ids[posmod(index + direction, ids.size())]
	hover = ""


func key(event: InputEventKey) -> void:
	var code := event.keycode
	if code == KEY_SPACE and not event.pressed:
		keyboard_firing = false
		return
	if not event.pressed or event.echo or event.alt_pressed or event.ctrl_pressed or event.meta_pressed:
		return
	if code == KEY_M:
		activate("mute")
		return
	if code == KEY_ESCAPE or code == KEY_P:
		match mode:
			Mode.PLAY: change(Mode.PAUSED)
			Mode.PAUSED: change(Mode.PLAY)
			Mode.OPTIONS, Mode.GUIDE: change(previous)
			Mode.RESULT: activate("quit")
		return
	if mode == Mode.PLAY:
		match code:
			KEY_SPACE:
				keyboard_firing = true
				run.shoot()
				sync_stage()
			KEY_F: activate("missile")
			KEY_G: activate("bubble")
			KEY_B: activate("bomb")
			KEY_E: activate("shield")
		return
	if code in [KEY_UP, KEY_LEFT, KEY_RIGHT, KEY_DOWN, KEY_TAB]:
		move_focus(-1 if code in [KEY_UP, KEY_LEFT] or event.shift_pressed else 1)
	elif code in [KEY_ENTER, KEY_KP_ENTER, KEY_SPACE]:
		if not focus.is_empty():
			activate(focus)
		else:
			match mode:
				Mode.TITLE: open_run()
				Mode.PAUSED: change(Mode.PLAY)
				Mode.GUIDE: activate("go")
				Mode.OPTIONS: change(previous)
				Mode.REFIT: move_focus(1)
				Mode.RESULT: open_run()
	elif mode == Mode.RESULT and code == KEY_R:
		open_run()
	elif mode == Mode.REFIT and code in [KEY_1, KEY_2, KEY_3]:
		activate("upgrade%d" % (code - KEY_1))


func aim_at(pos: Vector2) -> void:
	run.aim = ((pos - field.position) / field.size).clamp(Vector2.ZERO, Vector2.ONE)


func pointer_button(index: int, pos: Vector2, down: bool, canceled: bool) -> void:
	var id := find_button(pos, unit * 3.5 if index >= 0 else 0.0)
	if not down or canceled:
		if pointer == index:
			pointer = -1
		if held_button == index:
			var trigger := not canceled and id == pressed
			held_button = -1
			pressed = ""
			if trigger:
				activate(id)
		return
	focus = ""
	if not id.is_empty():
		if held_button == -1:
			held_button = index
			pressed = id
	elif mode == Mode.PLAY and pointer == -1:
		pointer = index
		aim_at(pos)
		run.shoot()
		sync_stage()


func _input(event: InputEvent) -> void:
	if event is InputEventKey:
		key(event)
	elif event is InputEventScreenTouch:
		touch = true
		hover = ""
		pointer_button(event.index, event.position, event.pressed, event.canceled)
	elif event is InputEventScreenDrag and pointer == event.index and mode == Mode.PLAY:
		aim_at(event.position)
	elif event is InputEventMouseMotion:
		mouse = event.position
		touch = false
		focus = ""
		hover = find_button(mouse)
		if mode == Mode.PLAY and (pointer == -2 or (pointer == -1 and hover.is_empty())):
			aim_at(mouse)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		touch = false
		pointer_button(-2, event.position, event.pressed, event.canceled)
	else:
		return
	get_viewport().set_input_as_handled()
	queue_redraw()


func _process(delta: float) -> void:
	clock += delta
	if mode == Mode.PLAY:
		if platform and platform.hidden():
			change(Mode.PAUSED)
			return
		var motion := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
		if motion != Vector2.ZERO:
			var speed := 0.45 if Input.is_key_pressed(KEY_SHIFT) else 1.22
			aim_at(screen_point(run.aim) + motion * field.size.y * speed * delta)
		accumulator += minf(delta, 0.2)
		while accumulator >= STEP and mode == Mode.PLAY:
			accumulator -= STEP
			age_effects(STEP)
			run.tick(STEP, keyboard_firing or pointer != -1)
			sync_stage()
	elif mode == Mode.RESULT and platform:
		var status: String = platform.shareStatus()
		if share_state != status:
			share_state = status
			queue_redraw()
	mouse_default_cursor_shape = CURSOR_POINTING_HAND if hover else (CURSOR_CROSS if mode == Mode.PLAY else CURSOR_ARROW)
	if mode == Mode.PLAY or (not reduced and mode == Mode.TITLE):
		queue_redraw()
