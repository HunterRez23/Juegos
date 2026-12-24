import React from 'react';
import { Check, Coins, Lock, ShoppingBag, Sparkles, Swords, Trophy, X } from 'lucide-react';
import { CUE_SKINS, CueSkinDef, CueSkinId, PlayerProfileState } from '../game/progression';

interface CueShopModalProps {
  open: boolean;
  profile: PlayerProfileState;
  onClose: () => void;
  onSelectCue: (skinId: CueSkinId) => void;
}

const CuePreviewSvg: React.FC<{ skin: CueSkinDef }> = ({ skin }) => (
  <svg className="cue-preview-svg" viewBox="0 0 280 20" aria-hidden="true">
    <defs>
      <linearGradient id={`shaft-${skin.id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={skin.shaftDark} />
        <stop offset="45%" stopColor={skin.shaftLight} />
        <stop offset="100%" stopColor={skin.shaftDark} />
      </linearGradient>
      <linearGradient id={`butt-${skin.id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={skin.buttSecondary} />
        <stop offset="45%" stopColor={skin.buttPrimary} />
        <stop offset="100%" stopColor={skin.buttSecondary} />
      </linearGradient>
    </defs>
    {/* Chalk tip + ferrule */}
    <rect x="6" y="7.5" width="6" height="5" rx="1.5" fill={skin.tipHex} />
    <rect x="12" y="7.3" width="9" height="5.4" fill={skin.ferruleHex} />
    {/* Tapered shaft */}
    <polygon points="21,7.3 144,5.4 144,14.6 21,12.7" fill={`url(#shaft-${skin.id})`} />
    {/* Joint collar */}
    <rect x="144" y="5.1" width="9" height="9.8" fill={skin.jointHex} />
    {/* Butt */}
    <polygon points="153,5.1 264,3.4 264,16.6 153,14.9" fill={`url(#butt-${skin.id})`} />
    {/* Point inlay */}
    <polygon points="156,7.6 196,10 156,12.4" fill={skin.inlayHex} opacity="0.92" />
    {/* Accent wrap rings */}
    <rect x="206" y="4.3" width="2.5" height="11.4" fill={skin.inlayHex} opacity="0.7" />
    <rect x="242" y="3.8" width="2.5" height="12.4" fill={skin.inlayHex} opacity="0.7" />
    {/* Butt cap + rubber bumper */}
    <rect x="260" y="3.5" width="5.5" height="13" fill={skin.capHex} />
    <rect x="265.5" y="4" width="6.5" height="12" rx="2" fill="#090b10" />
  </svg>
);

export const CueShopModal: React.FC<CueShopModalProps> = ({
  open,
  profile,
  onClose,
  onSelectCue,
}) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cueshop-title"
    >
      <div className="modal-card cueshop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Breakpoint Pro Shop</p>
            <h2 id="cueshop-title">Custom Cues &amp; Lounge Cash</h2>
          </div>
          <div className="cueshop-header-right">
            <div className="cueshop-balance mono">
              <Coins size={15} />
              <span>${profile.cash}</span>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Career stats & earning guide */}
        <div className="cueshop-stats-bar">
          <div className="cueshop-stat">
            <Sparkles size={13} />
            <span>Pots: <strong className="mono">{profile.totalPots}</strong></span>
          </div>
          <div className="cueshop-stat">
            <Trophy size={13} />
            <span>Rack Wins: <strong className="mono">{profile.totalRackWins}</strong></span>
          </div>
          <div className="cueshop-stat">
            <Swords size={13} />
            <span>Brawl KOs: <strong className="mono">{profile.totalBrawlWins}</strong></span>
          </div>
        </div>
        <p className="cueshop-earn-note">
          Earn cash live: <strong>+$15</strong> per pot · <strong>+$120</strong> per rack win ·{' '}
          <strong>+$85</strong> per Bar Brawl win (applies live in both 3D &amp; 2D!)
        </p>

        {/* Cue catalog grid */}
        <div className="cueshop-grid">
          {CUE_SKINS.map((skin) => {
            const unlocked = profile.unlockedCues.includes(skin.id);
            const equipped = profile.equippedCue === skin.id;
            const canAfford = profile.cash >= skin.price;
            return (
              <button
                key={skin.id}
                type="button"
                className={`cue-shop-card ${equipped ? 'is-equipped' : ''} ${
                  !unlocked && !canAfford ? 'is-locked' : ''
                }`}
                onClick={() => onSelectCue(skin.id)}
                disabled={!unlocked && !canAfford}
              >
                <div className="cue-card-top">
                  <div>
                    <strong>{skin.name}</strong>
                    <span>{skin.tagline}</span>
                  </div>
                  {equipped ? (
                    <span className="cue-status-badge is-eq">
                      <Check size={12} /> Equipped
                    </span>
                  ) : unlocked ? (
                    <span className="cue-status-badge is-own">Equip</span>
                  ) : (
                    <span className={`cue-status-badge ${canAfford ? 'is-buy' : 'is-lock'}`}>
                      {canAfford ? <ShoppingBag size={12} /> : <Lock size={12} />}
                      <span className="mono">${skin.price}</span>
                    </span>
                  )}
                </div>
                <CuePreviewSvg skin={skin} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
