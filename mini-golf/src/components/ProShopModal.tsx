import React from 'react';
import { Check, Coins, Lock, Sparkles, X } from 'lucide-react';
import { BALL_SKINS, TRAIL_STYLES } from '../game/progression';
import { BallSkinId, PlayerProfile, TrailStyleId } from '../game/types';

interface ProShopModalProps {
  open: boolean;
  profile: PlayerProfile;
  onSelectSkin: (id: BallSkinId) => void;
  onSelectTrail: (id: TrailStyleId) => void;
  onClose: () => void;
}

export const ProShopModal: React.FC<ProShopModalProps> = ({
  open,
  profile,
  onSelectSkin,
  onSelectTrail,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card shop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-kicker">FAIRWAY PRO SHOP</span>
            <h2>Custom Balls &amp; Trails</h2>
          </div>
          <div className="shop-head-right">
            <span className="coin-pill mono">
              <Coins size={14} />
              {profile.coins}
            </span>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close shop">
              <X size={16} />
            </button>
          </div>
        </div>

        <p className="setup-hint">
          Earn Fairway Coins from Pars, Birdies, Eagles, Hole-in-Ones, and completing 9-hole tours!
        </p>

        <div className="setup-section">
          <label className="setup-label">3D Golf Ball Skins</label>
          <div className="shop-grid">
            {BALL_SKINS.map((skin) => {
              const owned = profile.ownedSkins.includes(skin.id);
              const equipped = profile.equippedSkin === skin.id;
              const canBuy = profile.coins >= skin.price;
              return (
                <button
                  key={skin.id}
                  type="button"
                  disabled={!owned && !canBuy}
                  className={`shop-item ${equipped ? 'is-equipped' : ''}`}
                  onClick={() => onSelectSkin(skin.id)}
                >
                  <span
                    className="ball-preview"
                    style={{
                      background: `radial-gradient(circle at 32% 30%, ${skin.baseColor}, ${skin.accentColor})`,
                    }}
                  />
                  <div className="shop-item-info">
                    <strong>{skin.name}</strong>
                    <span className="mono shop-price">
                      {equipped ? (
                        <>
                          <Check size={12} /> Equipped
                        </>
                      ) : owned ? (
                        'Equip'
                      ) : (
                        <>
                          {!canBuy && <Lock size={11} />} ${skin.price}
                        </>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="setup-section">
          <label className="setup-label">Shot Trails</label>
          <div className="shop-grid">
            {TRAIL_STYLES.map((tr) => {
              const owned = profile.ownedTrails.includes(tr.id);
              const equipped = profile.equippedTrail === tr.id;
              const canBuy = profile.coins >= tr.price;
              return (
                <button
                  key={tr.id}
                  type="button"
                  disabled={!owned && !canBuy}
                  className={`shop-item ${equipped ? 'is-equipped' : ''}`}
                  onClick={() => onSelectTrail(tr.id)}
                >
                  <span
                    className="trail-preview"
                    style={{
                      background: tr.secondary
                        ? `linear-gradient(90deg, ${tr.color}, ${tr.secondary})`
                        : tr.color,
                    }}
                  />
                  <div className="shop-item-info">
                    <strong>{tr.name}</strong>
                    <span className="mono shop-price">
                      {equipped ? (
                        <>
                          <Sparkles size={12} /> Active
                        </>
                      ) : owned ? (
                        'Equip'
                      ) : (
                        <>
                          {!canBuy && <Lock size={11} />} ${tr.price}
                        </>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
