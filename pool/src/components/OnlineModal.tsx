import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  LogOut,
  Radio,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { buildInviteUrl, normalizeRoomCode, OnlineConnStatus } from '../game/online';
import { OnlineRole, PoolVariant } from '../game/types';

interface OnlineModalProps {
  open: boolean;
  status: OnlineConnStatus;
  statusMessage: string;
  roomCode: string;
  role: OnlineRole | null;
  playerName: string;
  opponentName: string;
  variant: PoolVariant;
  initialJoinCode?: string;
  onPlayerNameChange: (name: string) => void;
  onHostRoom: (variant: PoolVariant) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const OnlineModal: React.FC<OnlineModalProps> = ({
  open,
  status,
  statusMessage,
  roomCode,
  role,
  playerName,
  opponentName,
  variant: currentVariant,
  initialJoinCode,
  onPlayerNameChange,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onClose,
}) => {
  const [tab, setTab] = useState<'host' | 'join'>(initialJoinCode ? 'join' : 'host');
  const [hostVariant, setHostVariant] = useState<PoolVariant>(currentVariant);
  const [joinInput, setJoinInput] = useState<string>(initialJoinCode ?? '');
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinInput(initialJoinCode);
      setTab('join');
    }
  }, [initialJoinCode]);

  if (!open) return null;

  const isBusy = status === 'creating' || status === 'joining';
  const isWaiting = status === 'waiting';
  const isConnected = status === 'connected';

  const copyText = (text: string, which: 'code' | 'link') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMode(which);
    window.setTimeout(() => setCopiedMode(null), 1800);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="online-modal-title"
    >
      <div className="modal-card online-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Peer-to-Peer WebRTC · Real Internet 1v1</p>
            <h2 id="online-modal-title">Online 1v1 Pool</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="setup-stack">
          {/* Player Display Name */}
          <div className="setup-group">
            <label className="group-label" htmlFor="online-name-input">
              Your Table Name
            </label>
            <input
              id="online-name-input"
              type="text"
              className="online-input"
              value={playerName}
              maxLength={16}
              disabled={isConnected || isWaiting}
              placeholder="Enter your name..."
              onChange={(e) => onPlayerNameChange(e.target.value)}
            />
          </div>

          {/* Connected Active Room View */}
          {isConnected ? (
            <div className="online-live-box">
              <div className="online-status-row is-ok">
                <Wifi size={16} />
                <strong>Live Online Match Connected</strong>
              </div>
              <div className="online-room-summary">
                <div>
                  <span>Room Code</span>
                  <strong className="mono">{roomCode}</strong>
                </div>
                <div>
                  <span>Your Seat</span>
                  <strong>{role === 1 ? 'Host (P1)' : 'Guest (P2)'}</strong>
                </div>
                <div>
                  <span>Opponent</span>
                  <strong>{opponentName}</strong>
                </div>
              </div>
              <p className="online-helper">
                Play in <strong>3D</strong> or switch to <strong>2D [V]</strong> anytime — shots,
                spin, ball-in-hand, and pockets stay synced automatically!
              </p>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={onLeaveRoom}>
                  <LogOut size={15} />
                  <span>Leave Online Room</span>
                </button>
                <button type="button" className="btn-primary" onClick={onClose}>
                  <span>Return to Table</span>
                </button>
              </div>
            </div>
          ) : isWaiting ? (
            <div className="online-waiting-box">
              <div className="online-waiting-badge">
                <Radio size={15} className="spin-pulse" />
                <span>Waiting for Opponent to Join…</span>
              </div>

              <div className="online-code-display">
                <span className="code-kicker">SHARE THIS ROOM CODE</span>
                <strong className="room-code-big mono">{roomCode}</strong>
              </div>

              <div className="online-copy-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => copyText(roomCode, 'code')}
                >
                  {copiedMode === 'code' ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedMode === 'code' ? 'Code Copied!' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => copyText(buildInviteUrl(roomCode), 'link')}
                >
                  {copiedMode === 'link' ? <Check size={15} /> : <Link2 size={15} />}
                  <span>{copiedMode === 'link' ? 'Link Copied!' : 'Copy Invite Link'}</span>
                </button>
              </div>

              <p className="online-helper">
                Send the code or invite link to your friend on another PC or phone. The rack starts
                automatically the instant they connect!
              </p>

              <button type="button" className="btn-secondary online-cancel-btn" onClick={onLeaveRoom}>
                Cancel Room
              </button>
            </div>
          ) : (
            <>
              {/* Host vs Join Tab Switcher */}
              <div className="two-col-grid">
                <button
                  type="button"
                  className={`seg-card ${tab === 'host' ? 'is-active' : ''}`}
                  onClick={() => setTab('host')}
                >
                  <Globe size={16} />
                  <strong>Host a Room</strong>
                </button>
                <button
                  type="button"
                  className={`seg-card ${tab === 'join' ? 'is-active' : ''}`}
                  onClick={() => setTab('join')}
                >
                  <Users size={16} />
                  <strong>Join with Code</strong>
                </button>
              </div>

              {tab === 'host' ? (
                <div className="online-panel">
                  <div className="setup-group">
                    <label className="group-label">Match Ruleset</label>
                    <div className="two-col-grid">
                      <button
                        type="button"
                        className={`seg-card ${hostVariant === '8ball' ? 'is-active' : ''}`}
                        onClick={() => setHostVariant('8ball')}
                      >
                        <strong>8-Ball Classic</strong>
                      </button>
                      <button
                        type="button"
                        className={`seg-card ${hostVariant === '9ball' ? 'is-active' : ''}`}
                        onClick={() => setHostVariant('9ball')}
                      >
                        <strong>9-Ball Rotation</strong>
                      </button>
                    </div>
                  </div>
                  <p className="online-helper">
                    Creates a private 5-character room code you can text or share with a friend
                    anywhere — works right from GitHub Pages with no account required.
                  </p>
                  <button
                    type="button"
                    className="btn-primary online-submit-btn"
                    disabled={isBusy}
                    onClick={() => onHostRoom(hostVariant)}
                  >
                    {isBusy ? <Loader2 size={16} className="spin-icon" /> : <Globe size={16} />}
                    <span>{isBusy ? 'Creating Room…' : 'Create Online Room'}</span>
                  </button>
                </div>
              ) : (
                <div className="online-panel">
                  <div className="setup-group">
                    <label className="group-label" htmlFor="online-code-input">
                      Friend&apos;s Room Code
                    </label>
                    <input
                      id="online-code-input"
                      type="text"
                      className="online-input online-code-input mono"
                      value={joinInput}
                      maxLength={8}
                      placeholder="e.g. K7M9P"
                      onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && joinInput.length >= 4 && !isBusy) {
                          onJoinRoom(joinInput);
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-primary online-submit-btn"
                    disabled={isBusy || joinInput.length < 4}
                    onClick={() => onJoinRoom(joinInput)}
                  >
                    {isBusy ? <Loader2 size={16} className="spin-icon" /> : <Users size={16} />}
                    <span>{isBusy ? 'Connecting…' : 'Join Online Match'}</span>
                  </button>
                </div>
              )}

              {(status === 'error' || status === 'disconnected') && statusMessage && (
                <div className="online-error-banner">
                  <WifiOff size={15} />
                  <span>{statusMessage}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
