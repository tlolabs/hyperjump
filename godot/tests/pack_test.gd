extends SceneTree
## Exercise the actual exported scene and bytecode, with no source project mounted.

func _initialize() -> void:
	call_deferred("play")


func play() -> void:
	if not OS.get_cmdline_user_args().has("--test"):
		quit(1)
		return
	var scene = load("res://main.tscn")
	if not scene:
		quit(1)
		return
	var game = scene.instantiate()
	root.add_child(game)
	game.set_process(false)
	game.muted = true
	await process_frame
	await process_frame
	if not game.buttons.has("start"):
		printerr("Missing start control in pack")
		quit(1)
		return
	var event := InputEventScreenTouch.new()
	event.index = 0
	event.position = game.buttons["start"].get_center()
	event.pressed = true
	game._input(event)
	event.pressed = false
	game._input(event)
	var run = game.run
	run.rng.seed = 11545
	var refits := 0
	for frame in 700:
		if frame % 80 == 0:
			game.size = Vector2(390, 844) if frame % 160 == 0 else Vector2(1280, 720)
		if run.stage == run.Stage.REFIT:
			await process_frame
			if not game.buttons.has("upgrade0"):
				printerr("Missing refit control in pack")
				break
			game.activate("upgrade0")
			refits += 1
		if run.stage == run.Stage.JUMP:
			run.aim = run.beacon
		elif not run.active():
			break
		elif run.contacts:
			run.aim = run.target_point(run.boss if run.boss else run.contacts[0])
		game.keyboard_firing = true
		game._process(0.10)
		if frame % 6 == 0:
			await process_frame
	await process_frame
	var passed: bool = (run.stage == run.Stage.WON and game.buttons.has("retry")
		and game.veteran_unlocked and refits == 2 and game.best == run.score)
	if passed:
		print("Release mission passed with ", run.score, " points and ", run.kills, " kills.")
	else:
		printerr("Pack playthrough failed in stage ", run.stage, " after ", refits, " refits")
	game.queue_free()
	await create_timer(0.1).timeout
	quit(0 if passed else 1)
