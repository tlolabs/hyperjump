extends Node

const SAMPLES := {
	"pulse": [preload("res://audio/laser.mp3"), -7.0, 1.36],
	"missile": [preload("res://audio/missile.mp3"), -5.0, 1.0],
	"damage": [preload("res://audio/human.mp3"), -7.0, 1.0],
	"burst": [preload("res://audio/alien.mp3"), -3.0, 1.28],
	"boss": [preload("res://audio/boss.mp3"), 1.0, 0.85],
	"charge": [preload("res://audio/boss.mp3"), 0.0, 1.35],
	"nova": [preload("res://audio/missile.mp3"), -3.0, 0.65],
	"bubble": [preload("res://audio/missile.mp3"), -5.0, 1.5],
	"shield": [preload("res://audio/missile.mp3"), -9.0, 1.8],
	"supply": [preload("res://audio/laser.mp3"), -7.0, 2.2],
	"jump": [preload("res://audio/missile.mp3"), -5.0, 0.83],
	"win": [preload("res://audio/boss.mp3"), 0.0, 0.6],
}

var players := {}
var loop: AudioStreamPlayer
var effects_on := true


func _ready() -> void:
	loop = AudioStreamPlayer.new()
	loop.stream = preload("res://audio/run.ogg")
	loop.volume_db = -9.0
	add_child(loop)
	for id in SAMPLES:
		var player := AudioStreamPlayer.new()
		player.stream = SAMPLES[id][0]
		player.volume_db = SAMPLES[id][1]
		player.pitch_scale = SAMPLES[id][2]
		add_child(player)
		players[id] = player


func playback(music: bool, effects: bool) -> void:
	effects_on = effects
	if not effects:
		for player in players.values():
			player.stop()
	if music and not loop.playing and not loop.stream_paused:
		loop.play()
	elif loop.playing or loop.stream_paused:
		loop.stream_paused = not music


func cue(event: String) -> void:
	if effects_on and players.has(event):
		players[event].play()
