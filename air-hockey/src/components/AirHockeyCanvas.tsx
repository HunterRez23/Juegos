import React, { useCallback, useEffect, useRef } from 'react';
import { AiBrainState, createAiBrain, updateAiMallet } from '../game/ai';
import { hockeyAudio } from '../game/audio';
import { packSnapshot, SyncedSnapshot } from '../game/online';
import { resetForFaceOff, stepAirHockeyPhysics } from '../game/physics';
import { AirHockeyRenderer, CanvasTransform, clientToTable } from '../game/renderer';
import {
  CENTER_X,
  clampMalletPosition,
  getTableTheme,
  POWERUP_META,
  PUCK_R,
  TABLE_H,
  TABLE_W,
} from '../game/table';
import {
  ArenaWorld,
  MatchState,
  OnlineRole,
  ParticleFx,
  PhysicsEvent,
  PlayerSide,
  RailFlashFx,
  Vec2,
} from '../game/types';

interface AirHockeyCanvasProps {
  worldRef: React.MutableRefObject<ArenaWorld>;
  match: MatchState;
  matchRef: React.MutableRefObject<MatchState>;
  onlineRole: OnlineRole | null;
  remoteInputRef: React.MutableRefObject<Vec2 | null>;
  remoteSnapRef: React.MutableRefObject<SyncedSnapshot | null>;
  onSendInput: (x: number, y: number) => void;
  onSendState: (snap: SyncedSnapshot, force?: boolean) => void;
  onMatchUpdate: (updater: (prev: MatchState) => MatchState) => void;
}

const KEY_MOVE_SPEED = 980;

export const AirHockeyCanvas: React.FC<AirHockeyCanvasProps> = ({
  worldRef,
  match,
  matchRef,
  onlineRole,
  remoteInputRef,
  remoteSnapRef,
  onSendInput,
  onSendState,
  onMatchUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<AirHockeyRenderer | null>(null);
  const transformRef = useRef<CanvasTransform>({
    scale: 1,
    centerX: 0,
    centerY: 0,
    rotatedPortrait: false,
    flippedForP2: false,
  });

  const aiBrainRef = useRef<AiBrainState>(createAiBrain());
  const particlesRef = useRef<ParticleFx[]>([]);
  const railFlashesRef = useRef<RailFlashFx[]>([]);
  const shakeRef = useRef(0);

  // Active multi-touch / pointer tracking (supports simultaneous 2P touch play!)
  const pointerOwnersRef = useRef<Map<number, PlayerSide>>(new Map());
  const keysHeldRef = useRef<Set<string>>(new Set());
  const onlineRoleRef = useRef<OnlineRole | null>(onlineRole);
  onlineRoleRef.current = onlineRole;
  const onSendInputRef = useRef(onSendInput);
  onSendInputRef.current = onSendInput;
  const onSendStateRef = useRef(onSendState);
  onSendStateRef.current = onSendState;
  const lastCountdownIntRef = useRef<number>(0);

  useEffect(() => {
    rendererRef.current?.setTheme(getTableTheme(match.themeId));
  }, [match.themeId]);

  const spawnHitParticles = useCallback((events: PhysicsEvent[], themeId: MatchState['themeId']) => {
    const theme = getTableTheme(themeId);
    const pts = particlesRef.current;
    const flashes = railFlashesRef.current;

    for (const ev of events) {
      if (ev.type === 'malletHit') {
        const col = ev.side === 1 ? theme.p1Glow : theme.p2Glow;
        const count = 4 + Math.round(ev.intensity * 10);
        for (let i = 0; i < count; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 90 + Math.random() * (240 + ev.intensity * 320);
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 2 + Math.random() * 2.6,
            life: 0.22 + Math.random() * 0.16,
            maxLife: 0.38,
            color: col,
            kind: 'spark',
          });
        }
        pts.push({
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          radius: 16,
          life: 0.24,
          maxLife: 0.24,
          color: col,
          kind: 'ring',
        });
        if (ev.intensity > 0.65) {
          shakeRef.current = Math.max(shakeRef.current, ev.intensity * 5.5);
        }
      } else if (ev.type === 'railHit') {
        flashes.push({
          x: ev.x,
          y: ev.y,
          life: 0.22,
          maxLife: 0.22,
          color: theme.puckGlow,
        });
        const count = 3 + Math.round(ev.intensity * 5);
        for (let i = 0; i < count; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 60 + Math.random() * 190 * Math.max(0.3, ev.intensity);
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 1.8 + Math.random() * 2,
            life: 0.18 + Math.random() * 0.12,
            maxLife: 0.3,
            color: '#e2e8f0',
            kind: 'spark',
          });
        }
      } else if (ev.type === 'postHit') {
        flashes.push({
          x: ev.x,
          y: ev.y,
          life: 0.28,
          maxLife: 0.28,
          color: '#fde047',
        });
        for (let i = 0; i < 10; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 120 + Math.random() * 340;
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 2.2 + Math.random() * 2.2,
            life: 0.28 + Math.random() * 0.15,
            maxLife: 0.43,
            color: '#fef08a',
            kind: 'spark',
          });
        }
        shakeRef.current = Math.max(shakeRef.current, 4.5);
      } else if (ev.type === 'shieldBlock') {
        for (let i = 0; i < 16; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const spd = 100 + Math.random() * 320;
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 3 + Math.random() * 2.5,
            life: 0.35 + Math.random() * 0.2,
            maxLife: 0.55,
            color: '#34d399',
            kind: 'spark',
          });
        }
        shakeRef.current = Math.max(shakeRef.current, 6);
      } else if (ev.type === 'powerUp') {
        const col = POWERUP_META[ev.kind].color;
        pts.push({
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          radius: 22,
          life: 0.42,
          maxLife: 0.42,
          color: col,
          kind: 'ring',
        });
        for (let i = 0; i < 14; i += 1) {
          const a = (i / 14) * Math.PI * 2;
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * 210,
            vy: Math.sin(a) * 210,
            radius: 3,
            life: 0.35,
            maxLife: 0.35,
            color: col,
            kind: 'spark',
          });
        }
      } else if (ev.type === 'goal') {
        const col = ev.scorer === 1 ? theme.p1Glow : theme.p2Glow;
        const dir = ev.scorer === 1 ? -1 : 1;
        for (let i = 0; i < 42; i += 1) {
          const spread = (Math.random() - 0.5) * 2.1;
          const spd = 180 + Math.random() * 580;
          pts.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(spread) * spd * dir,
            vy: Math.sin(spread) * spd,
            radius: 2.8 + Math.random() * 3.8,
            life: 0.55 + Math.random() * 0.45,
            maxLife: 1.0,
            color: i % 3 === 0 ? '#ffffff' : col,
            kind: 'confetti',
          });
        }
        pts.push({
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          radius: 24,
          life: 0.5,
          maxLife: 0.5,
          color: col,
          kind: 'ring',
        });
        shakeRef.current = Math.max(shakeRef.current, 11);
      }
    }
  }, []);

  // Keyboard bindings (WASD for P1, Arrows for P2 in 2P mode, Space to launch/serve)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      keysHeldRef.current.add(e.code);
      if (e.code === 'Space' && matchRef.current.phase === 'ready') {
        e.preventDefault();
        hockeyAudio.unlock();
        onMatchUpdate((prev) =>
          prev.phase === 'ready'
            ? { ...prev, phase: 'countdown', countdownSec: 2.4, bannerText: 'Face-off!' }
            : prev,
        );
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };
    const onBlur = () => {
      keysHeldRef.current.clear();
      pointerOwnersRef.current.clear();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [matchRef, onMatchUpdate]);

  // Main 60-144Hz Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!rendererRef.current) {
      rendererRef.current = new AirHockeyRenderer(getTableTheme(matchRef.current.themeId));
    }

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;
    const FIXED_DT = 1 / 60;

    const frame = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const m = matchRef.current;
      const world = worldRef.current;
      const role = onlineRoleRef.current;
      const isOnlineGuest = m.mode === 'online' && role === 2;
      const isOnlineHost = m.mode === 'online' && role === 1;

      // 1. Keyboard striker input (smooth velocity-based movement on desktop!)
      const keys = keysHeldRef.current;
      const localSide: PlayerSide = isOnlineGuest ? 2 : 1;
      const localMallet = world.mallets[localSide - 1];
      const flipInput = isOnlineGuest ? -1 : 1;

      let k1x = 0;
      let k1y = 0;
      if (keys.has('KeyW')) k1y -= 1;
      if (keys.has('KeyS')) k1y += 1;
      if (keys.has('KeyA')) k1x -= 1;
      if (keys.has('KeyD')) k1x += 1;
      if (m.mode !== 'pvp') {
        if (keys.has('ArrowUp')) k1y -= 1;
        if (keys.has('ArrowDown')) k1y += 1;
        if (keys.has('ArrowLeft')) k1x -= 1;
        if (keys.has('ArrowRight')) k1x += 1;
      }
      if (k1x !== 0 || k1y !== 0) {
        const len = Math.hypot(k1x, k1y);
        const rot = transformRef.current.rotatedPortrait;
        const dx = rot ? -k1y / len : k1x / len;
        const dy = rot ? k1x / len : k1y / len;
        const next = clampMalletPosition(
          localSide,
          localMallet.targetX + dx * flipInput * KEY_MOVE_SPEED * rawDt,
          localMallet.targetY + dy * flipInput * KEY_MOVE_SPEED * rawDt,
          localMallet.radius,
        );
        localMallet.targetX = next.x;
        localMallet.targetY = next.y;
        if (isOnlineGuest) {
          onSendInputRef.current(next.x, next.y);
        }
      }

      if (m.mode === 'pvp') {
        let k2x = 0;
        let k2y = 0;
        if (keys.has('ArrowUp') || keys.has('KeyI')) k2y -= 1;
        if (keys.has('ArrowDown') || keys.has('KeyK')) k2y += 1;
        if (keys.has('ArrowLeft') || keys.has('KeyJ')) k2x -= 1;
        if (keys.has('ArrowRight') || keys.has('KeyL')) k2x += 1;
        if (k2x !== 0 || k2y !== 0) {
          const len = Math.hypot(k2x, k2y);
          const rot = transformRef.current.rotatedPortrait;
          const dx = rot ? -k2y / len : k2x / len;
          const dy = rot ? k2x / len : k2y / len;
          const m2 = world.mallets[1];
          const next = clampMalletPosition(
            2,
            m2.targetX + dx * KEY_MOVE_SPEED * rawDt,
            m2.targetY + dy * KEY_MOVE_SPEED * rawDt,
            m2.radius,
          );
          m2.targetX = next.x;
          m2.targetY = next.y;
        }
      }

      // 2. Online Guest: consume authoritative snapshot from Host + play audio & particles!
      if (isOnlineGuest) {
        const snap = remoteSnapRef.current;
        if (snap) {
          remoteSnapRef.current = null;
          // Sync pucks smoothly
          const prevTrails = new Map(world.pucks.map((p) => [p.id, p.trail]));
          world.pucks = snap.pucks.map((sp) => {
            const tr = prevTrails.get(sp.id) ?? [];
            if (Math.hypot(sp.vx, sp.vy) > 280) {
              tr.unshift({ x: sp.x, y: sp.y });
              if (tr.length > 11) tr.length = 11;
            } else if (tr.length > 0) {
              tr.pop();
            }
            return {
              id: sp.id,
              x: sp.x,
              y: sp.y,
              vx: sp.vx,
              vy: sp.vy,
              radius: PUCK_R,
              spin: 0,
              angle: (now * 0.004) % (Math.PI * 2),
              lastTouchedBy: null,
              turboTimer: sp.turbo,
              trail: tr,
            };
          });
          // Sync mallets (Host P1 authoritative; Guest P2 blends cleanly with local feel!)
          world.mallets[0].x = snap.mallets[0].x;
          world.mallets[0].y = snap.mallets[0].y;
          world.mallets[0].radius = snap.mallets[0].r;
          world.mallets[0].wideTimer = snap.mallets[0].wide;
          world.mallets[0].freezeTimer = snap.mallets[0].freeze;
          world.mallets[0].shieldHits = snap.mallets[0].shield;

          world.mallets[1].x = world.mallets[1].x * 0.3 + snap.mallets[1].x * 0.7;
          world.mallets[1].y = world.mallets[1].y * 0.3 + snap.mallets[1].y * 0.7;
          world.mallets[1].radius = snap.mallets[1].r;
          world.mallets[1].wideTimer = snap.mallets[1].wide;
          world.mallets[1].freezeTimer = snap.mallets[1].freeze;
          world.mallets[1].shieldHits = snap.mallets[1].shield;

          world.pickups = snap.pickups.map((pu) => ({
            id: pu.id,
            kind: pu.kind,
            x: pu.x,
            y: pu.y,
            radius: 22,
            life: pu.life,
            maxLife: 11,
          }));

          if (snap.events.length > 0) {
            hockeyAudio.playEvents(snap.events);
            spawnHitParticles(snap.events, m.themeId);
          }

          onMatchUpdate((prev) => ({
            ...prev,
            scores: snap.scores,
            phase: snap.phase,
            countdownSec: snap.countdownSec,
            winner: snap.winner,
            rallyHits: snap.rallyHits,
            lastShotKmh: snap.lastShotKmh,
            peakShotKmh: snap.peakShotKmh,
            bannerText: snap.bannerText,
            bannerAccent: snap.bannerAccent,
            p1Wins: snap.p1Wins,
            p2Wins: snap.p2Wins,
          }));
        }
      } else {
        // Authoritative Local / AI / Online-Host Simulation
        if (isOnlineHost && remoteInputRef.current) {
          const ri = remoteInputRef.current;
          const clamped = clampMalletPosition(2, ri.x, ri.y, world.mallets[1].radius);
          world.mallets[1].targetX = clamped.x;
          world.mallets[1].targetY = clamped.y;
        }

        const frameEvents: PhysicsEvent[] = [];

        if (m.phase === 'countdown') {
          const nextCd = m.countdownSec - rawDt;
          const whole = Math.ceil(nextCd);
          if (whole > 0 && whole !== lastCountdownIntRef.current) {
            lastCountdownIntRef.current = whole;
            hockeyAudio.playCountdownTick(false);
          }
          if (nextCd <= 0) {
            lastCountdownIntRef.current = 0;
            hockeyAudio.playCountdownTick(true);
            onMatchUpdate((prev) => ({
              ...prev,
              phase: 'playing',
              countdownSec: 0,
              bannerText:
                prev.ruleset === 'arcade'
                  ? 'Live! Grab center power-ups & rip slapshots'
                  : 'Face-off live — first to ' + prev.targetScore + ' wins!',
              bannerAccent: 'neutral',
            }));
          } else {
            m.countdownSec = nextCd;
          }
        } else if (m.phase === 'goalPause') {
          m.goalPauseTimer -= rawDt;
          if (m.goalPauseTimer <= 0) {
            resetForFaceOff(world, m.serveTo);
            onMatchUpdate((prev) => ({
              ...prev,
              phase: 'playing',
              goalPauseTimer: 0,
              bannerText: `${prev.playerNames[(prev.serveTo ?? 1) - 1]} receives the puck!`,
              bannerAccent: prev.serveTo === 1 ? 'p1' : 'p2',
            }));
          }
        } else if (m.phase === 'playing') {
          accum += rawDt;
          let steps = 0;
          while (accum >= FIXED_DT && steps < 4) {
            if (m.mode === 'ai') {
              updateAiMallet(world, aiBrainRef.current, m.aiDifficulty, FIXED_DT);
            }
            const evs = stepAirHockeyPhysics(world, FIXED_DT, m.ruleset);
            if (evs.length > 0) {
              frameEvents.push(...evs);
            }
            accum -= FIXED_DT;
            steps += 1;
          }

          if (frameEvents.length > 0) {
            hockeyAudio.playEvents(frameEvents);
            spawnHitParticles(frameEvents, m.themeId);

            let goalEv: Extract<PhysicsEvent, { type: 'goal' }> | null = null;
            let hitEv: Extract<PhysicsEvent, { type: 'malletHit' }> | null = null;
            let powerEv: Extract<PhysicsEvent, { type: 'powerUp' }> | null = null;
            let shieldEv: Extract<PhysicsEvent, { type: 'shieldBlock' }> | null = null;

            for (const ev of frameEvents) {
              if (ev.type === 'goal') goalEv = ev;
              else if (ev.type === 'malletHit') hitEv = ev;
              else if (ev.type === 'powerUp') powerEv = ev;
              else if (ev.type === 'shieldBlock') shieldEv = ev;
            }

            if (goalEv) {
              const scorer = goalEv.scorer;
              const nextScores: [number, number] = [
                m.scores[0] + (scorer === 1 ? 1 : 0),
                m.scores[1] + (scorer === 2 ? 1 : 0),
              ];
              const wonMatch = nextScores[scorer - 1] >= m.targetScore;
              const serveTo: PlayerSide = scorer === 1 ? 2 : 1;
              if (wonMatch) {
                hockeyAudio.playVictoryFanfare();
              }
              const speedTag =
                goalEv.speedKmh >= 120 ? ` · ${goalEv.speedKmh} KM/H ROCKET!` : '';
              onMatchUpdate((prev) => ({
                ...prev,
                scores: nextScores,
                lastScorer: scorer,
                serveTo,
                phase: wonMatch ? 'gameOver' : 'goalPause',
                goalPauseTimer: wonMatch ? 0 : 1.35,
                winner: wonMatch ? scorer : null,
                rallyHits: 0,
                lastShotKmh: goalEv.speedKmh,
                peakShotKmh: Math.max(prev.peakShotKmh, goalEv.speedKmh),
                p1Wins: prev.p1Wins + (wonMatch && scorer === 1 ? 1 : 0),
                p2Wins: prev.p2Wins + (wonMatch && scorer === 2 ? 1 : 0),
                bannerText: wonMatch
                  ? `${prev.playerNames[scorer - 1]} wins the match ${nextScores[0]}–${nextScores[1]}!`
                  : `GOAL! ${prev.playerNames[scorer - 1]} scores${speedTag}`,
                bannerAccent: scorer === 1 ? 'p1' : 'p2',
              }));
            } else if (powerEv) {
              const meta = POWERUP_META[powerEv.kind];
              onMatchUpdate((prev) => ({
                ...prev,
                bannerText: `${prev.playerNames[powerEv.side - 1]} activated ${meta.label}!`,
                bannerAccent: 'power',
              }));
            } else if (shieldEv) {
              onMatchUpdate((prev) => ({
                ...prev,
                bannerText: `${prev.playerNames[shieldEv.side - 1]}'s GOAL SHIELD deflected the shot!`,
                bannerAccent: 'power',
              }));
            } else if (hitEv) {
              const nextRally = m.rallyHits + 1;
              m.rallyHits = nextRally;
              m.bestRally = Math.max(m.bestRally, nextRally);
              m.lastShotKmh = hitEv.speedKmh;
              m.peakShotKmh = Math.max(m.peakShotKmh, hitEv.speedKmh);
              if (hitEv.speedKmh >= 135 || nextRally % 6 === 0) {
                onMatchUpdate((prev) => ({
                  ...prev,
                  rallyHits: nextRally,
                  bestRally: Math.max(prev.bestRally, nextRally),
                  lastShotKmh: hitEv.speedKmh,
                  peakShotKmh: Math.max(prev.peakShotKmh, hitEv.speedKmh),
                  bannerText:
                    hitEv.speedKmh >= 135
                      ? `${hitEv.speedKmh} KM/H SLAPSHOT · ${nextRally}-Hit Rally!`
                      : `${nextRally}-Hit Rally!`,
                  bannerAccent: hitEv.side === 1 ? 'p1' : 'p2',
                }));
              }
            }
          }
        } else {
          accum = 0;
        }

        if (isOnlineHost) {
          const snap = packSnapshot(world, matchRef.current, frameEvents);
          onSendStateRef.current(snap, frameEvents.length > 0);
        }
      }

      // 3. Update Particles, Rail Flashes & Micro Screen-Shake
      const pts = particlesRef.current;
      for (let i = pts.length - 1; i >= 0; i -= 1) {
        const pt = pts[i];
        pt.life -= rawDt;
        if (pt.life <= 0) {
          pts.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * rawDt;
        pt.y += pt.vy * rawDt;
        const damp = pt.kind === 'confetti' ? 0.94 : 0.89;
        pt.vx *= damp;
        pt.vy *= damp;
      }

      const flashes = railFlashesRef.current;
      for (let i = flashes.length - 1; i >= 0; i -= 1) {
        flashes[i].life -= rawDt;
        if (flashes[i].life <= 0) flashes.splice(i, 1);
      }

      shakeRef.current *= Math.exp(-15 * rawDt);
      if (shakeRef.current < 0.15) shakeRef.current = 0;
      const shakeX = (Math.random() - 0.5) * 2 * shakeRef.current;
      const shakeY = (Math.random() - 0.5) * 2 * shakeRef.current;

      // 4. Center Rink Status Overlay (Ready / Countdown / Goal!)
      const theme = getTableTheme(m.themeId);
      let overlayBigText: string | null = null;
      let overlaySubText: string | null = null;
      let overlayAccent = theme.p1Glow;

      if (m.phase === 'ready') {
        overlayBigText = 'HYPERGLIDE';
        overlaySubText = 'MOVE STRIKER OR CLICK TO DROP PUCK';
        overlayAccent = theme.p1Glow;
      } else if (m.phase === 'countdown') {
        const n = Math.max(1, Math.ceil(m.countdownSec));
        overlayBigText = String(n);
        overlaySubText = 'GET READY';
        overlayAccent = '#38bdf8';
      } else if (m.phase === 'goalPause' && m.lastScorer) {
        overlayBigText = 'GOAL!';
        overlaySubText = `${m.playerNames[m.lastScorer - 1].toUpperCase()} · ${m.scores[0]} – ${m.scores[1]}`;
        overlayAccent = m.lastScorer === 1 ? theme.p1Glow : theme.p2Glow;
      }

      const rect = container.getBoundingClientRect();
      transformRef.current = rendererRef.current!.render({
        ctx,
        width: rect.width,
        height: rect.height,
        world,
        particles: pts,
        railFlashes: flashes,
        shakeX,
        shakeY,
        flippedForP2: isOnlineGuest,
        timeSec: now / 1000,
        overlayBigText,
        overlaySubText,
        overlayAccent,
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [matchRef, onMatchUpdate, remoteInputRef, remoteSnapRef, spawnHitParticles, worldRef]);

  const applyPointerToTable = useCallback(
    (pointerId: number, clientX: number, clientY: number, isDown: boolean, pointerType: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const pt = clientToTable(clientX, clientY, rect, transformRef.current);
      const m = matchRef.current;
      const world = worldRef.current;
      const role = onlineRoleRef.current;

      // Auto-start cleanly on first touch/click when waiting on Ready screen
      if (isDown && m.phase === 'ready') {
        hockeyAudio.unlock();
        onMatchUpdate((prev) =>
          prev.phase === 'ready'
            ? { ...prev, phase: 'playing', bannerText: 'Match live — strike fast!' }
            : prev,
        );
      }

      let side: PlayerSide;
      if (m.mode === 'online' && role === 2) {
        side = 2;
      } else if (m.mode === 'pvp') {
        if (isDown) {
          side = pt.x <= CENTER_X ? 1 : 2;
          pointerOwnersRef.current.set(pointerId, side);
        } else {
          side = pointerOwnersRef.current.get(pointerId) ?? (pointerType === 'mouse' ? 1 : pt.x <= CENTER_X ? 1 : 2);
        }
      } else {
        side = 1;
      }

      const mallet = world.mallets[side - 1];
      const clamped = clampMalletPosition(side, pt.x, pt.y, mallet.radius);
      mallet.targetX = clamped.x;
      mallet.targetY = clamped.y;

      if (m.mode === 'online' && role === 2) {
        onSendInputRef.current(clamped.x, clamped.y);
      }
    },
    [matchRef, onMatchUpdate, worldRef],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    hockeyAudio.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    applyPointerToTable(e.pointerId, e.clientX, e.clientY, true, e.pointerType);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const isMouse = e.pointerType === 'mouse';
    if (!isMouse && !pointerOwnersRef.current.has(e.pointerId)) return;
    applyPointerToTable(e.pointerId, e.clientX, e.clientY, false, e.pointerType);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerOwnersRef.current.delete(e.pointerId);
  };

  return (
    <div ref={containerRef} className="arena-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="arena-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
    </div>
  );
};
