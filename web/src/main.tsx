import { Component, useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Euler, Vector3 } from 'three';
import { GameAudio } from './audio';
import { Drag } from './drag';
import { Game, type GameAction, type Stage } from './game';
import { SpaceScene } from './scene';
import { shareScore } from './share';
import './style.css';

type Screen = 'ready' | 'playing' | 'paused' | 'victory' | 'defeat';
type MouseMode = 'idle' | 'lock' | 'drag';

const weapons = [
  { action: 'primary', key: 'Space', label: 'Pulse cannon' },
  { action: 'missile', key: 'F', label: 'Missiles' },
  { action: 'bubble', key: 'G', label: 'Bubble gun' },
  { action: 'bomb', key: 'B', label: 'Bombs' },
  { action: 'shield', key: 'E', label: 'Shield' },
] as const;

const actionByKey: Readonly<Partial<Record<string, GameAction>>> = {
  Space: 'primary', KeyF: 'missile', KeyG: 'bubble', KeyB: 'bomb', KeyE: 'shield',
};

const stageLabels: Record<Stage, string> = {
  assault: 'Alien assault',
  approach: 'Planet approach',
  boss: 'Overmind encounter',
  victory: 'Planet secured',
  defeat: 'Hull breached',
};

const pitchLimit = 55 * Math.PI / 180;
const turnScale = 0.0022;

function getHud(game: Game) {
  return {
    stage: game.stage,
    score: game.score,
    hull: Math.ceil(game.health),
    maxHull: game.maxHealth,
    energy: Math.round(game.shieldEnergy),
    shieldActive: game.shieldActive,
    missiles: game.missiles,
    bubbles: game.bubbleAmmo,
    bombs: game.bombs,
    progress: game.progress,
    nav: game.nav,
    message: game.message,
    bossHealth: game.bossHealth,
    latched: game.latchedMouths.length,
  };
}

type Hud = ReturnType<typeof getHud>;

function StatusMeter({ label, value, limit, warning = false }: {
  label: string; value: number; limit: number; warning?: boolean;
}) {
  return (
    <div className={`status-meter${warning ? ' is-warning' : ''}`}>
      <div className="meter-heading"><span>{label}</span><strong>{value}<span> / {limit}</span></strong></div>
      <div className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={value}>
        <div style={{ width: `${value / limit * 100}%` }} />
      </div>
    </div>
  );
}

function Cockpit({ hud, muted, dragMode, onPause, onMute, fire }: {
  hud: Hud; muted: boolean; dragMode: boolean; onPause: () => void; onMute: () => void;
  fire: (action: GameAction) => void;
}) {
  const counts = { primary: '∞', missile: hud.missiles, bubble: hud.bubbles, bomb: hud.bombs, shield: hud.shieldActive ? 'ON' : 'OFF' };
  return (
    <div className={`cockpit${dragMode ? ' drag-mode' : ''}`}>
      <div className="cockpit-frame" aria-hidden="true" />
      <header className="flight-board">
        <div className="ship-status">
          <StatusMeter label="Hull" value={hud.hull} limit={hud.maxHull} warning={hud.hull <= 2} />
          <StatusMeter label={hud.shieldActive ? 'Shield active' : 'Shield'} value={hud.energy} limit={100} />
        </div>
        <div className="navigation">
          <div className="nav-stage">{stageLabels[hud.stage]}</div>
          <div className="nav-direction">{hud.nav}</div>
          <div className="mission-track" aria-hidden="true"><div style={{ width: `${hud.progress * 100}%` }} /></div>
        </div>
        <div className="score-panel"><span>Score</span><strong>{String(hud.score).padStart(3, '0')}</strong></div>
      </header>
      <div className="reticle" aria-hidden="true"><i /><i /><i /><i /><b /></div>
      {hud.bossHealth !== null && (
        <div className="boss-meter"><StatusMeter label="Overmind hull" value={hud.bossHealth} limit={38} warning /></div>
      )}
      <footer className="flight-console">
        <div className="transmission" role="status">
          {hud.latched > 0 && <p className="hull-warning">Hull contact · Engage shield</p>}
          <p>{hud.message}</p>
        </div>
        <div className="arsenal" aria-label="Weapon status">
          {weapons.map(({ action, key, label }) => (
            <button type="button" className="weapon" key={action} disabled={!dragMode || counts[action] === 0}
              aria-label={`${label} ${counts[action]}`} aria-pressed={action === 'shield' ? hud.shieldActive : undefined}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                fire(action);
              }}
              onClick={(event) => { if (event.detail === 0) fire(action); }}>
              <span className="weapon-reserve"><kbd>{key}</kbd><strong>{counts[action]}</strong></span>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="flight-hints">
          <span>{dragMode ? 'Drag to aim · Tap to fire' : 'Mouse to aim · Click to fire'}</span>
          <button type="button" tabIndex={dragMode ? 0 : -1} onClick={onPause}><kbd>Esc</kbd> Pause</button>
          <button type="button" tabIndex={dragMode ? 0 : -1} onClick={onMute}><kbd>M</kbd> {muted ? 'Unmute' : 'Mute'}</button>
        </div>
      </footer>
    </div>
  );
}

function RendererUnavailable({ lost = false }: { lost?: boolean }) {
  return (
    <div className="renderer-error" role="alert">
      <h1>Hyper Jump</h1>
      <p>{lost ? 'The browser lost its graphics context. Reload this page to start a new mission.' :
        'This game needs WebGL 2. Enable hardware acceleration or open it in a desktop browser with WebGL 2 support.'}</p>
    </div>
  );
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <RendererUnavailable /> : this.props.children;
  }
}

function App() {
  const [game] = useState(() => new Game());
  const [audio] = useState(() => new GameAudio());
  const [screen, setScreen] = useState<Screen>('ready');
  const [hud, setHud] = useState(() => getHud(game));
  const [muted, setMuted] = useState(false);
  const [dragMode, setDragMode] = useState(false);
  const [lockFailed, setLockFailed] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [rendererFailed, setRendererFailed] = useState(false);
  const [sensitivity, setSensitivity] = useState(1);
  const [shareMessage, setShareMessage] = useState('');

  const gameSurface = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const currentScreen = useRef<Screen>('ready');
  const inputMode = useRef<MouseMode>('idle');
  const captureTimer = useRef<number | undefined>(undefined);
  const [drag] = useState(() => new Drag());
  const touchLaunch = useRef(false);
  const view = useRef({ yaw: 0, pitch: 0 }).current;
  const aim = useRef(new Vector3(0, 0, -1)).current;
  const rotation = useRef(new Euler(0, 0, 0, 'YXZ')).current;
  const hudTime = useRef(0);

  const showScreen = useCallback((nextScreen: Screen) => {
    currentScreen.current = nextScreen;
    setScreen(nextScreen);
  }, []);

  const clearCaptureRequest = useCallback(() => {
    window.clearTimeout(captureTimer.current);
    captureTimer.current = undefined;
  }, []);

  const releaseInput = useCallback(() => {
    const hadLock = inputMode.current === 'lock';
    inputMode.current = 'idle';
    clearCaptureRequest();
    drag.cancel();
    if (hadLock && gameSurface.current?.contains(document.pointerLockElement)) document.exitPointerLock();
  }, [clearCaptureRequest, drag]);

  const pause = useCallback(() => {
    if (currentScreen.current !== 'playing') {
      if (captureTimer.current !== undefined) releaseInput();
      return;
    }
    showScreen('paused');
    releaseInput();
    audio.stop();
  }, [audio, releaseInput, showScreen]);

  const onRendererReady = useCallback((canvas: HTMLCanvasElement) => {
    setSceneReady(true);
    canvas.addEventListener('webglcontextlost', () => {
      pause();
      setRendererFailed(true);
    }, { once: true });
  }, [pause]);

  const changeMute = useCallback(() => {
    audio.muted = !audio.muted;
    if (audio.muted) audio.stop();
    else audio.unlock();
    setMuted(audio.muted);
  }, [audio]);

  const applyLook = useCallback((dx: number, dy: number) => {
    const scale = turnScale * sensitivity;
    view.yaw = (view.yaw - dx * scale) % (Math.PI * 2);
    view.pitch = Math.max(-pitchLimit, Math.min(pitchLimit, view.pitch - dy * scale));
    rotation.set(view.pitch, view.yaw, 0);
    aim.set(0, 0, -1).applyEuler(rotation).normalize();
  }, [aim, rotation, sensitivity, view]);

  const fire = useCallback((action: GameAction) => {
    if (currentScreen.current !== 'playing') return;
    game.act(action, aim);
    for (const sound of game.drainSounds()) audio.play(sound);
    setHud(getHud(game));
    if (game.stage === 'victory') {
      showScreen('victory');
      releaseInput();
    }
  }, [aim, audio, game, releaseInput, showScreen]);

  const lockError = useCallback(() => {
    if (captureTimer.current === undefined) return;
    clearCaptureRequest();
    setLockFailed(true);
  }, [clearCaptureRequest]);

  const startOrResume = useCallback((useDrag = false) => {
    if (!sceneReady || captureTimer.current !== undefined || currentScreen.current === 'playing') return;
    const canvas = gameSurface.current?.querySelector('canvas');
    if (!canvas) return;

    if (currentScreen.current === 'victory' || currentScreen.current === 'defeat') {
      setShareMessage('');
      game.restart();
      view.pitch = 0;
      view.yaw = 0;
      aim.set(0, 0, -1);
      setHud(getHud(game));
      showScreen('ready');
    }

    setLockFailed(false);
    if (useDrag || !canvas.requestPointerLock) {
      inputMode.current = 'drag';
      setDragMode(true);
      audio.unlock();
      showScreen('playing');
      return;
    }

    // Some embedded browsers expose pointer lock but never settle the request.
    const request = window.setTimeout(lockError, 3000);
    captureTimer.current = request;
    try {
      void canvas.requestPointerLock()?.catch(() => {
        if (captureTimer.current === request) lockError();
      });
    } catch {
      lockError();
    }
    audio.unlock();
  }, [aim, audio, game, lockError, sceneReady, showScreen, view]);

  useEffect(() => {
    const onLockChange = () => {
      if (gameSurface.current?.contains(document.pointerLockElement)) {
        if (captureTimer.current !== undefined) {
          clearCaptureRequest();
          inputMode.current = 'lock';
          setDragMode(false);
          showScreen('playing');
        } else if (inputMode.current !== 'lock') {
          document.exitPointerLock();
        }
      } else if (inputMode.current === 'lock') {
        pause();
      }
    };

    const onMouseMove = (event: MouseEvent) => {
      if (currentScreen.current === 'playing' && inputMode.current === 'lock') applyLook(event.movementX, event.movementY);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const activeScreen = currentScreen.current;
      if (event.code === 'Escape' && activeScreen === 'playing') pause();
      if (event.code === 'KeyM' && activeScreen === 'playing' && !event.repeat) changeMute();
      if (event.code === 'KeyR' && (activeScreen === 'victory' || activeScreen === 'defeat') && !event.repeat) {
        startOrResume(dragMode);
      }
      const action = actionByKey[event.code];
      if (!action || activeScreen !== 'playing') return;
      if (event.target instanceof HTMLButtonElement && event.code === 'Space') return;
      event.preventDefault();
      if (!event.repeat) fire(action);
    };

    const onVisibility = () => {
      if (document.hidden) pause();
    };

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', lockError);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', pause);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', lockError);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', pause);
    };
  }, [applyLook, changeMute, clearCaptureRequest, dragMode, fire, lockError, pause, showScreen, startOrResume]);

  useEffect(() => () => {
    releaseInput();
    audio.dispose();
  }, [audio, releaseInput]);

  useEffect(() => {
    if (screen === 'playing' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (screen !== 'playing' && sceneReady) playButton.current?.focus({ preventScroll: true });
  }, [sceneReady, screen]);

  const onFrame = useCallback((delta: number) => {
    if (currentScreen.current !== 'playing') {
      if ((currentScreen.current === 'victory' || currentScreen.current === 'defeat') &&
          (game.bursts.length || game.muzzleTimer || game.bombFlashTimer || game.flashTimer)) game.tick(delta, aim);
      return;
    }
    game.tick(delta, aim);
    for (const sound of game.drainSounds()) audio.play(sound);

    const flash = feedback.current;
    if (flash) {
      flash.style.setProperty('--hit', String(Math.min(0.35, game.flashTimer * 2)));
      flash.style.setProperty('--bomb', String(Math.min(0.32, game.bombFlashTimer * 1.8)));
      flash.classList.toggle('is-firing', game.muzzleTimer > 0);
    }

    hudTime.current += delta;
    const ended = game.stage === 'victory' || game.stage === 'defeat';
    if (ended || hudTime.current >= 1 / 15) {
      setHud(getHud(game));
      hudTime.current = 0;
    }
    if (ended) {
      showScreen(game.stage === 'victory' ? 'victory' : 'defeat');
      releaseInput();
    }
  }, [aim, audio, game, releaseInput, showScreen]);

  function beginPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || currentScreen.current !== 'playing') return;
    if (inputMode.current === 'lock') fire('primary');
    else if (inputMode.current === 'drag' && drag.start(event)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function movePointer(event: ReactPointerEvent<HTMLDivElement>) {
    drag.move(event, applyLook);
  }

  function finishPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.finish(event.pointerId, event.type)) fire('primary');
  }

  async function share() {
    const page = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href || location.href;
    const result = await shareScore(navigator, hud.score, screen === 'victory', page);
    if (currentScreen.current === screen) setShareMessage(result);
  }

  const ready = screen === 'ready';
  const final = screen === 'victory' || screen === 'defeat';
  const titles = { ready: 'Hyper Jump', paused: 'Flight paused', victory: 'Planet secured', defeat: 'Hull breached' };
  const buttonLabel = ready ? 'Launch mission' : final ? 'Fly again' : 'Resume flight';
  return (
    <main className={`game-shell screen-${screen}`}>
      <div
        className="game-surface"
        ref={gameSurface}
        onPointerDown={beginPointer}
        onPointerMove={movePointer}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onLostPointerCapture={finishPointer}
      >
        <SpaceScene game={game} view={view} onFrame={onFrame} onRendererReady={onRendererReady} showPreview={ready} className="space-scene" />
      </div>
      {rendererFailed ? (
        <RendererUnavailable lost />
      ) : screen === 'playing' ? (
        <div className="feedback" ref={feedback}>
          <div className="impact-flash" aria-hidden="true" />
          <Cockpit hud={hud} muted={muted} dragMode={dragMode} onPause={pause} onMute={changeMute} fire={fire} />
        </div>
      ) : (
        <div className="menu-layer">
          <section className="flight-menu" aria-labelledby="flight-title">
            <div className="menu-label"><span />{ready ? 'Orbital defense' : 'Hyper Jump'}</div>
            <h1 id="flight-title">{ready ? <>Hyper{' '}<span>Jump</span></> : titles[screen]}</h1>
            <p className="briefing">
              {ready ? 'Break the alien assault, follow the planet beacon, and destroy the Overmind.' :
                final ? `Final score ${hud.score}` : 'Your mission will resume from here.'}
            </p>
            <div className="menu-actions">
              <button type="button" className="launch" ref={playButton} disabled={!sceneReady}
                onPointerDown={(event) => { touchLaunch.current = event.pointerType !== 'mouse'; }}
                onClick={() => startOrResume(touchLaunch.current || dragMode || matchMedia('(pointer: coarse)').matches)}>
                {sceneReady ? buttonLabel : 'Loading flight deck…'}
              </button>
              <button type="button" className="mute" aria-pressed={muted} onClick={changeMute}>{muted ? 'Sound off' : 'Sound on'}</button>
              {final && <button type="button" className="mute" onClick={share}>Share score</button>}
            </div>
            {final && shareMessage && <p className="share-message" role="status">{shareMessage}</p>}
            {lockFailed && (
              <p className="capture-error" role="status">Mouse capture is unavailable. <button type="button" onClick={() => startOrResume(true)}>Play with drag controls</button></p>
            )}
            {final ? <p className="restart-hint">Press <kbd>R</kbd> to fly again</p> : (
              <div className="menu-controls" aria-label="Flight controls">
                <p className="touch-hint">Drag to aim and tap to fire. Tap the weapon buttons to use ammo or raise your shield.</p>
                <div><kbd>Mouse</kbd><span>Aim</span></div>
                <div><kbd>Click / Space</kbd><span>Fire</span></div>
                {weapons.slice(1).map(({ key, label }) => <div key={key}><kbd>{key}</kbd><span>{label}</span></div>)}
              </div>
            )}
            {!ready && !final && (
              <label className="sensitivity">Aim sensitivity
                <input type="range" min="0.35" max="2.4" step="0.05" value={sensitivity} onChange={(event) => setSensitivity(event.currentTarget.valueAsNumber)} />
              </label>
            )}
          </section>
          <div className="menu-corner" aria-hidden="true" />
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<SceneBoundary><App /></SceneBoundary>);
