import alien from '../../alien sound.mp3?url';
import boss from '../../boss sound.mp3?url';
import humanHit from '../../human hit.mp3?url';
import laser from '../../laser shot.mp3?url';
import missile from '../../missile shot.mp3?url';
import type { SoundName } from './game';

const clips: Record<SoundName, { url: string; volume: number }> = {
  laser: { url: laser, volume: 0.45 },
  missile: { url: missile, volume: 0.7 },
  human_hit: { url: humanHit, volume: 0.75 },
  boss: { url: boss, volume: 0.9 },
  alien: { url: alien, volume: 0.45 },
};

export class GameAudio {
  muted = false;
  private context?: AudioContext;
  private buffers = new Map<SoundName, AudioBuffer>();
  private playing = new Map<SoundName, AudioBufferSourceNode>();

  unlock() {
    try {
      if (!this.context) {
        const context = new AudioContext();
        this.context = context;
        for (const name of Object.keys(clips) as SoundName[]) {
          void fetch(clips[name].url)
            .then((response) => {
              if (!response.ok) throw new Error(`Audio download failed for ${name}`);
              return response.arrayBuffer();
            })
            .then((bytes) => context.decodeAudioData(bytes))
            .then((buffer) => {
              if (this.context === context) this.buffers.set(name, buffer);
            })
            .catch(() => undefined);
        }
      }
      void this.context.resume().catch(() => undefined);
    } catch {
      // A missing audio device or API does not interrupt play.
    }
  }

  play(name: SoundName) {
    const context = this.context;
    const buffer = this.buffers.get(name);
    if (!context || context.state !== 'running' || !buffer || this.muted) return;

    this.playing.get(name)?.stop();
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = clips[name].volume;
    source.buffer = buffer;
    source.connect(gain).connect(context.destination);
    source.onended = () => {
      if (this.playing.get(name) === source) this.playing.delete(name);
      source.disconnect();
      gain.disconnect();
    };
    this.playing.set(name, source);
    source.start();
  }

  stop() {
    for (const source of this.playing.values()) source.stop();
    this.playing.clear();
  }

  dispose() {
    this.stop();
    void this.context?.close().catch(() => undefined);
    this.context = undefined;
    this.buffers.clear();
  }
}
