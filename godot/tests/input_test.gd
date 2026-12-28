extends SceneTree
## Headless scene tests. No browser, window events or controller hardware needed.
const Scene := preload("res://main.tscn")
const Screen := preload("res://game.gd")
const Mission := preload("res://mission.gd")
const Mode := Screen.Mode

var game: Screen
var checks := 0
var failures := 0


func expect(value: bool, detail: String) -> void:
	checks += 1
	if not value:
		failures += 1
		printerr("FAIL ", detail)


func key(code: Key, down := true) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = down
	game._input(event)


func tap(index: int, point: Vector2, down: bool, canceled := false) -> void:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = point
	event.pressed = down
	event.canceled = canceled
	game._input(event)


func button(id: String, finger := 1) -> void:
	expect(game.buttons.has(id), "button exists " + id)
	if game.buttons.has(id):
		var pos: Vector2 = game.buttons[id].get_center()
		tap(finger, pos, true)
		tap(finger, pos, false)


func validate_buttons(tag: String) -> void:
	expect(not game.buttons.is_empty(), "drawn " + tag)
	for id in game.buttons:
		var rect: Rect2 = game.buttons[id]
		expect(game.safe.encloses(rect), "%s %s safe bounds" % [tag, id])
		for other in game.buttons:
			if other < id:
				expect(not game.buttons[other].intersects(rect), "%s %s and %s overlap" % [tag, id, other])


func _initialize() -> void:
	call_deferred("exercise")


func exercise() -> void:
	if not OS.get_cmdline_user_args().has("--test"):
		printerr("Run with -- --test to isolate saved settings")
		quit(1)
		return
	game = Scene.instantiate()
	root.add_child(game)
	game.set_process(false)
	game.sharing_available = true
	game.fullscreen_available = true
	await process_frame
	await process_frame
	expect(game.mode == Mode.TITLE and not game.audio.loop.playing, "silent title")
	key(KEY_ENTER)
	await process_frame
	expect(game.mode == Mode.PLAY and game.audio.loop.playing, "start audio on input")
	key(KEY_SPACE)
	game._process(0.18)
	key(KEY_SPACE, false)
	expect(game.run.shots == 2, "keyboard hold and release")
	key(KEY_E)
	expect(game.run.shield, "keyboard shield toggle")
	key(KEY_M)
	expect(game.muted and not game.audio.effects_on and game.audio.loop.stream_paused, "mute")
	key(KEY_M)
	expect(not game.muted and game.audio.loop.playing, "unmute")
	game._notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	var elapsed := game.run.elapsed
	game._process(0.2)
	expect(game.mode == Mode.PAUSED and game.run.elapsed == elapsed, "auto pause and freeze")
	key(KEY_ESCAPE)
	expect(game.mode == Mode.PLAY, "keyboard resume")
	await process_frame
	var point := game.field.get_center()
	tap(0, point, true)
	button("bubble")
	expect(game.run.bubbles == 1 and game.pointer == 0, "secondary touch casts while firing")
	var drag := InputEventScreenDrag.new()
	drag.index = 0
	drag.position = game.screen_point(Vector2(0.22, 0.74))
	game._input(drag)
	expect(game.run.aim.is_equal_approx(Vector2(0.22, 0.74)), "drag aims")
	tap(0, point, false, true)
	expect(game.pointer == -1, "canceled touches release fire")
	var click := InputEventMouseButton.new()
	click.position = point
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	game._input(click)
	expect(game.pointer == -2 and game.run.aim.is_equal_approx(Vector2(0.5, 0.5)), "mouse aim")
	click.pressed = false
	game._input(click)
	expect(game.pointer == -1, "release mouse")
	game.run.finish_wave()
	game.sync_stage()
	await process_frame
	expect(game.mode == Mode.REFIT, "upgrade selection")
	key(KEY_1)
	expect(game.mode == Mode.PLAY and game.run.wave == 1, "upgrade and resume")
	game.run.score = 3000
	game.run.shield = false
	game.run.hurt(10)
	game.sync_stage()
	await process_frame
	expect(game.mode == Mode.RESULT and game.best == 3000 and game.record, "record loss score")
	key(KEY_R)
	expect(game.mode == Mode.PLAY and game.run.score == 0 and game.best == 3000, "clean retry")
	key(KEY_P)
	await process_frame
	button("quit")
	await process_frame
	expect(game.mode == Mode.TITLE and not game.run, "back to title")
	var edge := Vector2(game.buttons["guide"].get_center().x, game.buttons["guide"].end.y + game.unit)
	expect(game.find_button(edge) == "" and game.find_button(edge, 3.5 * game.unit) == "guide", "extra touch padding")
	button("guide")
	await process_frame
	button("back")
	await process_frame
	button("options")
	await process_frame
	button("reduce")
	await process_frame
	expect(game.reduced, "reduced motion")
	button("back")
	await process_frame
	button("start")
	expect(game.mode == Mode.PLAY and game.pointer == -1, "start touch is not a shot")
	game.muted = true
	game.sync_audio()
	game.veteran_unlocked = true
	for res in [Vector2(320, 568), Vector2(390, 844), Vector2(844, 390), Vector2(768, 1024),
			Vector2(1024, 768), Vector2(1280, 720), Vector2(1920, 1080), Vector2(2560, 1080)]:
		game.size = res
		game.layout()
		if res.x == 844:
			game.safe = game.safe.grow_individual(-45, 0, -45, -21)
			game.resize_field()
		for mode in [Mode.TITLE, Mode.GUIDE, Mode.OPTIONS, Mode.PLAY, Mode.PAUSED, Mode.REFIT, Mode.RESULT]:
			game.change(mode)
			await process_frame
			validate_buttons("%s mode %d" % [res, mode])
	game.queue_free()
	await create_timer(0.14).timeout
	print("Scene checks: %d, failures: %d" % [checks, failures])
	quit(int(failures > 0))
