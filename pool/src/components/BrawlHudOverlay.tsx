import React from 'react';
import { Flame, Hand, MousePointerClick, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { BrawlHudSnapshot } from '../game/brawl';

interface BrawlHudOverlayProps {
  hud: BrawlHudSnapshot;
  pointerLocked: boolean;
}

export const BrawlHudOverlay: React.FC<BrawlHudOverlayProps> = ({ hud, pointerLocked }) => {
  const playerPct = Math.max(0, Math.min(100, (hud.playerHp / hud.playerMaxHp) * 100));

  return (
    <div className="brawl-hud-layer" aria-live="polite">
      {/* Screen-edge Damage Vignette & Counter Glow */}
      {hud.hurtFlash > 0.04 && (
        <div
          className="brawl-hurt-vignette"
          style={{ opacity: Math.min(0.85, hud.hurtFlash * 0.85) }}
        />
      )}
      {hud.counterReadyTimer > 0 && <div className="brawl-counter-vignette" />}

      {/* Center Reticle / Hit-Confirm Crosshair */}
      {!hud.finished && (
        <div className={`brawl-reticle ${hud.hitConfirmFlash > 0.1 ? 'is-hit' : ''}`}>
          <span className="brawl-reticle-dot" />
        </div>
      )}

      {/* Top Fighting Game VS Health Bars & Bouncer Timer */}
      <div className="brawl-top-strip">
        <div className="brawl-hp-card is-player">
          <div className="brawl-hp-head">
            <span className="brawl-name-tag">
              <Swords size={13} />
              <strong>YOU</strong>
              {hud.isBlocking && <span className="brawl-state-badge is-block">BLOCK</span>}
              {hud.isDucking && <span className="brawl-state-badge is-duck">DUCK</span>}
            </span>
            <span className="mono brawl-hp-num">
              {hud.playerHp}/{hud.playerMaxHp}
            </span>
          </div>
          <div className="brawl-hp-track">
            <div
              className={`brawl-hp-fill ${
                playerPct > 50 ? 'is-high' : playerPct > 25 ? 'is-mid' : 'is-low'
              }`}
              style={{ width: `${playerPct}%` }}
            />
          </div>
          <div className="brawl-weapon-row">
            <span className={`brawl-weapon-chip ${hud.playerWeapon !== 'fists' ? 'is-armed' : ''}`}>
              <Hand size={12} />
              <span>{hud.playerWeaponLabel}</span>
              {hud.playerWeaponUses > 0 && (
                <strong className="mono">×{hud.playerWeaponUses}</strong>
              )}
            </span>
          </div>
        </div>

        <div className="brawl-timer-badge">
          <Flame size={14} />
          <span className="brawl-timer-kicker">BRAWL</span>
          <strong className="mono">{hud.timeRemaining}s</strong>
        </div>

        <div className="brawl-enemies-col">
          {hud.enemies.map((e) => {
            const pct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
            return (
              <div
                key={e.id}
                className={`brawl-hp-card is-enemy ${e.knockedDown ? 'is-ko' : ''} ${
                  e.windingUp ? 'is-danger' : ''
                }`}
              >
                <div className="brawl-hp-head">
                  <span className="mono brawl-hp-num">
                    {e.knockedDown ? 'KO' : `${e.hp}/${e.maxHp}`}
                  </span>
                  <span className="brawl-name-tag">
                    {e.blinded && <span className="brawl-state-badge is-blind">BLIND</span>}
                    <strong>{e.name}</strong>
                  </span>
                </div>
                <div className="brawl-hp-track">
                  <div className="brawl-hp-fill is-enemy-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Comic Speech Callout Bubble */}
      {hud.calloutText && !hud.finished && (
        <div className="brawl-callout-banner">
          <span className="brawl-callout-speaker">{hud.calloutSpeaker}</span>
          <p>&ldquo;{hud.calloutText}&rdquo;</p>
        </div>
      )}

      {/* Split-Second Counter / Dodge Flash Prompt OR Counter Ready Banner */}
      {!hud.finished && hud.counterReadyTimer > 0 ? (
        <div className="brawl-counter-flash is-ready">
          <Zap size={18} />
          <span>COUNTER READY! LEFT-CLICK TO SMASH!</span>
        </div>
      ) : !hud.finished && hud.activePrompt ? (
        <div
          className={`brawl-counter-flash ${
            hud.activePrompt.action === 'duck' ? 'is-duck' : 'is-parry'
          }`}
        >
          {hud.activePrompt.action === 'parry' ? <Shield size={18} /> : <Zap size={18} />}
          <span>{hud.activePrompt.label}</span>
        </div>
      ) : null}

      {/* Nearby 3D Bar Weapon Pickup Prompt */}
      {!hud.finished && hud.nearbyPickup && (
        <div className="brawl-pickup-pill">
          <Sparkles size={14} />
          <span>
            Press <kbd>E</kbd> to grab <strong>{hud.nearbyPickup.label}</strong>
          </span>
        </div>
      )}

      {/* Post-KO / Bouncer Dramatic Finish Card */}
      {hud.finished && hud.result && (
        <div className={`brawl-finish-card ${hud.result.won ? 'is-win' : 'is-loss'}`}>
          <span className="brawl-finish-kicker">
            {hud.result.won ? 'BAR BRAWL VICTORY' : 'BOUNCER INTERVENTION'}
          </span>
          <h3>{hud.result.headline}</h3>
          <p>{hud.result.subtext}</p>
          <div className="brawl-finish-stats mono">
            <span>KOs: {hud.result.knockouts}</span>
            <span>·</span>
            <span>Counters: {hud.result.counters}</span>
          </div>
        </div>
      )}

      {/* Click-to-Lock Mouse Hint when Pointer Lock isn't active yet (e.g. random post-shot brawl or after Esc) */}
      {!hud.finished && !pointerLocked && (
        <div className="brawl-lock-hint">
          <MousePointerClick size={14} />
          <span>
            <strong>Click anywhere</strong> to lock mouse for FPS look (<kbd>Esc</kbd> to unlock)
          </span>
        </div>
      )}

      {/* Bottom Brawl Controls Strip */}
      <div className="brawl-controls-dock">
        <span>
          <kbd>Mouse</kbd> Look · <kbd>WASD</kbd>+<kbd>Shift</kbd> Run · <kbd>L-Click</kbd>{' '}
          Punch/Throw · <kbd>R-Click</kbd> Block/Parry · <kbd>C</kbd> Duck · <kbd>Space</kbd>{' '}
          Heavy · <kbd>E</kbd> Grab · <kbd>Esc</kbd> Unlock
        </span>
      </div>
    </div>
  );
};
