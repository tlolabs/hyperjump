"""Exercise the Panda3D game without opening a window or using input devices."""
import random
import unittest
from unittest.mock import patch

from panda3d.core import ClockObject, Vec3, loadPrcFileData

from main import AlienShooterGame


class DesktopGame(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        loadPrcFileData("", "window-type offscreen\nload-display p3tinydisplay\n"
                            "audio-library-name null\nwin-size 360 202\nmodel-cache-dir")
        for method in ("_configure_mouse", "_update_camera", "center_pointer"):
            control = patch.object(AlienShooterGame, method, return_value=None)
            control.start()
            cls.addClassCleanup(control.stop)
        cls.game = AlienShooterGame()
        cls.addClassCleanup(cls.game.destroy)
        cls.clock = ClockObject.getGlobalClock()
        cls.clock.setMode(ClockObject.MNonRealTime)
        cls.clock.setDt(1 / 30)

    def setUp(self):
        random.seed(248)
        self.game.game_over = True
        self.game.restart_game()

    def step(self, frames=1):
        for _ in range(frames):
            self.clock.tick()
            self.game.update(None)

    def test_campaign_and_restart(self):
        game = self.game
        stages = set()
        for _ in range(30 * 50):
            stages.add(game.stage)
            if game.game_over:
                break
            if game.aliens:
                target = game.boss or game.aliens[0]
                game.camera.lookAt(target.root)
                game.fire_primary()
            self.step()
        self.assertEqual(stages, {"assault", "approach", "boss", "victory"})
        self.assertGreaterEqual(game.score, game.assault_target + 25)
        game.restart_game()
        self.assertEqual(game.stage, "assault")
        self.assertFalse(game.game_over)
        self.assertEqual(game.game_over_text.getText(), "")
        self.assertFalse(game.aliens or game.latched_mouths or game.projectiles or game.effects)

    def test_hits_require_intersection_and_pick_nearest_surface(self):
        game = self.game
        game.spawn_alien()
        game.aliens[0].root.setPos(20, 100, 0)
        game.spawn_power_bubble("shield", Vec3(0, 20, 0))
        game.power_bubbles[0].root.setPos(4, 20, 0)
        self.assertEqual(game._find_hitscan_target(), (None, None))
        game.aliens[0].root.setX(0)
        self.assertEqual(game._find_hitscan_target()[0], "alien")
        game.power_bubbles[0].root.setX(0)
        self.assertEqual(game._find_hitscan_target()[0], "power")

    def test_victory_freezes_combat_even_with_parasites(self):
        game = self.game
        game.stage = "boss"
        game.spawn_alien("boss")
        game.boss.hp = 1
        game._attach_mouth(1)
        game.health = 1
        game.bubble_ammo = 1
        game.camera.lookAt(game.boss.root)
        game.fire_bubble_gun()
        # Place a shot on the boss and make the parasite bite on this same frame.
        game.projectiles[0].root.setPos(game.boss.root.getPos())
        game.latched_mouths[0].damage_timer = 0
        self.step(210)
        self.assertEqual((game.stage, game.health, game.score), ("victory", 1, 25))
        self.assertIn("PLANET SECURED", game.game_over_text.getText())
        self.assertIn("Press R", game.message_text.getText())

    def test_defeat_keeps_restart_message_and_stops_incoming_fire(self):
        game = self.game
        game.health = 1
        game._attach_mouth(1)
        game._attach_mouth(1)
        self.step(60)
        self.assertTrue(game.game_over)
        self.assertEqual(game.health, 0)
        self.assertIn("HULL BREACH", game.game_over_text.getText())
        self.assertIn("Press R", game.message_text.getText())
        self.assertFalse(game.aliens)

    def test_boss_shot_reaches_player_and_navigation_knows_behind(self):
        game = self.game
        game.stage = "boss"
        game.planet.show()
        game.camera.lookAt(-game.planet.getPos())
        game._update_nav_text()
        self.assertIn("BEHIND", game.nav_text.getText())
        game.spawn_alien("boss")
        game._spawn_enemy_mouth(game.boss)
        for _ in range(200):
            game._update_projectiles(1 / 30)
        self.assertEqual(len(game.latched_mouths), 1)


if __name__ == "__main__":
    unittest.main()
