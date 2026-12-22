import React from 'react';
import { Coins, Flame, Gauge, ShieldCheck, Wrench, X } from 'lucide-react';
import { UPGRADE_COSTS } from '../game/cars';
import { PlayerProfile, UpgradeLevels } from '../game/types';

interface GarageModalProps {
  open: boolean;
  profile: PlayerProfile;
  onUpgrade: (part: keyof UpgradeLevels) => void;
  onClose: () => void;
}

const PARTS: {
  key: keyof UpgradeLevels;
  label: string;
  desc: string;
  bonus: string;
  icon: React.ReactNode;
}[] = [
  {
    key: 'engine',
    label: 'Twin-Turbo Engine',
    desc: 'Higher straight-line velocity and explosive corner-exit punch',
    bonus: '+3.2% Top Speed · +4.5% Accel per tier',
    icon: <Gauge size={18} />,
  },
  {
    key: 'tires',
    label: 'Slick Compound Tires',
    desc: 'Sharper turn-in bite and confident lateral traction across curbs',
    bonus: '+3.0% Handling · +4.5% Grip per tier',
    icon: <ShieldCheck size={18} />,
  },
  {
    key: 'turbo',
    label: 'Nitro & Drift Core',
    desc: 'Faster drift boost generation and stronger nitro surge power',
    bonus: '+9% Drift Charge · +2.5% Nitro Power per tier',
    icon: <Flame size={18} />,
  },
];

export const GarageModal: React.FC<GarageModalProps> = ({
  open,
  profile,
  onUpgrade,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="garage-title">
      <div className="modal-card garage-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">
              <Wrench size={13} /> Performance Tuning
            </p>
            <h2 id="garage-title">Pit Garage &amp; Upgrades</h2>
          </div>
          <div className="garage-header-right">
            <div className="credits-pill">
              <Coins size={15} />
              <span className="mono">{profile.credits} CR</span>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close garage">
              <X size={18} />
            </button>
          </div>
        </div>

        <p className="garage-intro">
          Upgrades apply across your entire garage. Earn credits by finishing races and chasing podiums.
        </p>

        <div className="upgrade-list">
          {PARTS.map((part) => {
            const level = profile.upgrades[part.key];
            const maxed = level >= 3;
            const cost = maxed ? 0 : UPGRADE_COSTS[level];
            const canAfford = !maxed && profile.credits >= cost;

            return (
              <div key={part.key} className="upgrade-card">
                <div className="upgrade-icon">{part.icon}</div>
                <div className="upgrade-copy">
                  <div className="upgrade-title-row">
                    <strong>{part.label}</strong>
                    <div className="tier-pips">
                      {[0, 1, 2].map((idx) => (
                        <span key={idx} className={`tier-pip ${idx < level ? 'is-filled' : ''}`} />
                      ))}
                    </div>
                  </div>
                  <p>{part.desc}</p>
                  <span className="upgrade-bonus">{part.bonus}</span>
                </div>
                <button
                  type="button"
                  className={`upgrade-buy-btn ${maxed ? 'is-maxed' : ''}`}
                  disabled={maxed || !canAfford}
                  onClick={() => onUpgrade(part.key)}
                >
                  {maxed ? 'MAXED' : `${cost} CR`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
