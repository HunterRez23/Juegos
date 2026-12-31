import React, { useState } from 'react';
import { Check, Copy, Globe, Link2, LogOut, Wifi, X } from 'lucide-react';
import { buildInviteUrl, normalizeRoomCode, OnlineConnStatus } from '../game/online';
import { OnlineRole, RulesetMode } from '../game/types';

interface OnlineModalProps {
  open: boolean;
  status: OnlineConnStatus;
  statusMessage: string;
  roomCode: string;
  role: OnlineRole | null;
  playerName: string;
  opponentName: string;
  ruleset: RulesetMode;
  initialJoinCode: string;
  onPlayerNameChange: (name: string) => void;
  onHostRoom: (ruleset: RulesetMode) => void;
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
  ruleset,
  initialJoinCode,
  onPlayerNameChange,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onClose,
}) => {
  const [joinInput, setJoinInput] = useState(initialJoinCode);
  const [hostRuleset, setHostRuleset] = useState<RulesetMode>(ruleset);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const isInRoom = status === 'creating' || status === 'waiting' || status === 'joining' || status === 'connected';

  const copyText = (text: string, which: 'code' | 'link') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (which === 'code') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card online-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-kicker">PEER-TO-PEER 1V1</span>
            <h2>Online Air Hockey</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close online lobby">
            <X size={16} />
          </button>
        </div>

        <div className="setup-section">
          <label className="setup-label" htmlFor="hockey-player-name">
            Your Nickname
          </label>
          <input
            id="hockey-player-name"
            className="text-input"
            type="text"
            maxLength={16}
            value={playerName}
            disabled={isInRoom}
            onChange={(e) => onPlayerNameChange(e.target.value)}
            placeholder="Your name"
          />
        </div>

        {status === 'connected' ? (
          <div className="online-active-box">
            <div className="online-status-pill is-connected">
              <Wifi size={14} />
              <span>Connected · Room {roomCode}</span>
            </div>
            <p className="setup-hint">
              Playing as <strong>{role === 1 ? 'Host (P1)' : 'Guest (P2)'}</strong> against{' '}
              <strong>{opponentName}</strong>. Your home goal is always on your side!
            </p>
            <div className="online-actions">
              <button type="button" className="btn-primary" onClick={onClose}>
                Back to Match
              </button>
              <button type="button" className="btn-danger" onClick={onLeaveRoom}>
                <LogOut size={14} />
                <span>Leave Room</span>
              </button>
            </div>
          </div>
        ) : isInRoom && role === 1 ? (
          <div className="online-active-box">
            <div className="online-status-pill is-waiting">
              <Globe size={14} />
              <span>{statusMessage || `Room ${roomCode} open`}</span>
            </div>
            <div className="room-code-display mono">{roomCode}</div>
            <div className="online-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => copyText(roomCode, 'code')}
              >
                {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedCode ? 'Copied Code' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => copyText(buildInviteUrl(roomCode), 'link')}
              >
                {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
                <span>{copiedLink ? 'Copied Link' : 'Copy Invite Link'}</span>
              </button>
            </div>
            <button type="button" className="btn-ghost-sm" onClick={onLeaveRoom}>
              Cancel Room
            </button>
          </div>
        ) : (
          <>
            <div className="online-split">
              <div className="online-pane">
                <h3>Host a Table</h3>
                <div className="segmented-row two">
                  <button
                    type="button"
                    className={`seg-btn ${hostRuleset === 'classic' ? 'is-active' : ''}`}
                    onClick={() => setHostRuleset('classic')}
                  >
                    Classic
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${hostRuleset === 'arcade' ? 'is-active' : ''}`}
                    onClick={() => setHostRuleset('arcade')}
                  >
                    Powers
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-primary full"
                  onClick={() => onHostRoom(hostRuleset)}
                >
                  <Globe size={15} />
                  <span>Create Room Code</span>
                </button>
              </div>

              <div className="online-pane">
                <h3>Join a Friend</h3>
                <input
                  className="text-input mono room-input"
                  type="text"
                  maxLength={8}
                  value={joinInput}
                  onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                  placeholder="ENTER CODE"
                />
                <button
                  type="button"
                  className="btn-secondary full"
                  disabled={joinInput.length < 4 || status === 'joining'}
                  onClick={() => onJoinRoom(joinInput)}
                >
                  <Wifi size={15} />
                  <span>{status === 'joining' ? 'Connecting...' : 'Join Room'}</span>
                </button>
              </div>
            </div>

            {statusMessage && (
              <p className={`online-feedback ${status === 'error' ? 'is-error' : ''}`}>
                {statusMessage}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};
