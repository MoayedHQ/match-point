import React, { useEffect, useRef, useState } from 'react';
import { useNuiEvent } from '../hooks/useNuiEvent';
import { HudData, VoiceData, ConfigData } from '../types/hud';

const TAU = Math.PI * 2;
const ROSETTE = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * TAU;
  return { x: 60 + Math.cos(angle) * 22, y: 60 + Math.sin(angle) * 22 };
});
const NOTCHES = Array.from({ length: 60 }, (_, i) => {
  const angle = (i / 60) * TAU;
  const inner = i % 5 === 0 ? 40 : 42;
  return `M${(60 + Math.cos(angle) * 44).toFixed(1)} ${(60 + Math.sin(angle) * 44).toFixed(1)}L${(60 + Math.cos(angle) * inner).toFixed(1)} ${(60 + Math.sin(angle) * inner).toFixed(1)}`;
}).join('');

interface Props {
  config: ConfigData;
}

const PlayerHUD: React.FC<Props> = ({ config }) => {
  const [hud, setHud] = useState<HudData>({
    health: 100,
    armour: 0,
    playerName: 'UNKNOWN',
    serverId: '0',
    avatar: config.avatarConfig.Fallback,
    source: 'fallback',
  });
  const [voice, setVoice] = useState<VoiceData>({ talking: false, range: 2 });
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [hits, setHits] = useState(0);
  const lastHealth = useRef(hud.health);

  useNuiEvent<HudData>('hud:update', setHud);
  useNuiEvent<VoiceData>('voice:update', setVoice);

  useEffect(() => setAvatarFailed(false), [hud.avatar]);

  useEffect(() => {
    if (hud.health < lastHealth.current) setHits((count) => count + 1);
    lastHealth.current = hud.health;
  }, [hud.health]);

  const { LowThreshold, CriticalThreshold } = config.healthConfig;
  const tone = hud.health <= CriticalThreshold ? 'critical' : hud.health <= LowThreshold ? 'low' : '';

  return (
    <div className={`player ${tone} ${voice.talking ? 'talking' : ''} ${hud.health <= 0 ? 'dead' : ''}`}>
      <div className="dial">
        {hits > 0 && <i key={hits} className="pulse" />}
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <g className="rose">
            {ROSETTE.map((c) => (
              <circle key={c.x + c.y} cx={c.x} cy={c.y} r="22" />
            ))}
          </g>
          <path className="notches" d={NOTCHES} />
          <g className="ring">
            <circle className="track" cx="60" cy="60" r="50" />
            <circle className="ghost" cx="60" cy="60" r="50" pathLength={100} strokeDasharray={`${hud.health} 100`} />
            <circle className="life" cx="60" cy="60" r="50" pathLength={100} strokeDasharray={`${hud.health} 100`} />
            {hud.armour > 0 && <circle className="platingTrack" cx="60" cy="60" r="56" />}
            {hud.armour > 0 && (
              <circle
                className="plating"
                cx="60"
                cy="60"
                r="56"
                pathLength={100}
                strokeDasharray={`${hud.armour} 100`}
              />
            )}
          </g>
        </svg>
        {config.avatarConfig.Enabled && (
          <span className="face">
            {avatarFailed ? (
              <b>{hud.playerName.charAt(0).toUpperCase()}</b>
            ) : (
              <img src={hud.avatar} alt="" onError={() => setAvatarFailed(true)} />
            )}
          </span>
        )}
      </div>
      <div className="vitals">
        <div className="numbers">
          <b className="hp">{hud.health}</b>
          {hud.armour > 0 && (
            <span className="armour">
              {hud.armour}
              <small>SHIELD</small>
            </span>
          )}
        </div>
        <i className="silk" />
        <div className="identity">
          <span className="name">{hud.playerName}</span>
          <span className="id">#{hud.serverId}</span>
          <span className="range" aria-hidden="true">
            {[1, 2, 3].map((level) => (
              <i key={level} className={`${voice.range >= level ? 'on' : ''} ${voice.talking ? 'live' : ''}`} />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
};

export default PlayerHUD;
