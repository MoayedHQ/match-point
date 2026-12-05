import React, { useEffect, useRef, useState } from 'react';
import { useNuiEvent } from '../hooks/useNuiEvent';
import { WeaponData, ConfigData } from '../types/hud';

interface Props {
  config: ConfigData;
}

const MAX_ROUNDS = 60;
const RECOIL = [
  { transform: 'translate(-50%, -50%) translate(9px, -3px) rotate(7deg)' },
  { transform: 'translate(-50%, -50%)' },
];
const TAU = Math.PI * 2;

function roundMark(index: number, total: number) {
  const angle = (index / total) * TAU - Math.PI / 2;
  const point = (radius: number) =>
    `${(60 + Math.cos(angle) * radius).toFixed(1)} ${(60 + Math.sin(angle) * radius).toFixed(1)}`;
  return `M${point(46)}L${point(55)}`;
}

const ROSETTE = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * TAU;
  return { x: 60 + Math.cos(angle) * 19, y: 60 + Math.sin(angle) * 19 };
});

const WeaponHUD: React.FC<Props> = ({ config }) => {
  const [weapon, setWeapon] = useState<WeaponData>({ visible: false, weapon: 'unarmed', ammo: 0, reserve: 0 });
  const clipSizes = useRef<Record<string, number>>({});
  const lastAmmo = useRef(0);
  const gun = useRef<HTMLImageElement>(null);

  useNuiEvent<WeaponData>('weapon:update', setWeapon);

  useEffect(() => {
    if (weapon.ammo < lastAmmo.current)
      gun.current?.animate(RECOIL, { duration: 170, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    lastAmmo.current = weapon.ammo;
  }, [weapon.ammo]);

  if (!weapon.visible && config.WeaponHUD?.HideWhenUnarmed) return null;

  const empty = weapon.ammo === 0 && weapon.reserve === 0;
  const clip = Math.max(clipSizes.current[weapon.weapon] ?? 1, weapon.ammo);
  clipSizes.current[weapon.weapon] = clip;
  const share = weapon.ammo / clip;
  const total = Math.min(clip, MAX_ROUNDS);
  const filled = Math.ceil(share * total);

  return (
    <div className={`weapon ${weapon.visible ? '' : 'hidden'} ${share <= 0.25 ? 'lastRounds' : ''}`}>
      <div className="magazine">
        <div className="count">
          <span>{weapon.reserve} /</span>
          <b className={empty ? 'empty' : ''}>{weapon.ammo}</b>
        </div>
        <i className="silk" />
        <small>{weapon.weapon.replace(/^weapon_/, '')}</small>
      </div>
      <div className="dial">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="edge" cx="60" cy="60" r="41" />
          <g className="marks" style={{ strokeWidth: Math.max(1.5, Math.min(4.5, 170 / total)) }}>
            {Array.from({ length: total }, (_, i) => (
              <path key={i} className={i >= total - filled ? 'live' : ''} d={roundMark(i, total)} />
            ))}
          </g>
          <g className="rosette">
            {ROSETTE.map((c) => (
              <circle key={c.x + c.y} cx={c.x} cy={c.y} r="19" />
            ))}
          </g>
        </svg>
        <img ref={gun} className="gun" src="gun.webp" alt="" />
      </div>
    </div>
  );
};

export default WeaponHUD;
