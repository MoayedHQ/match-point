import React, { useEffect, useState } from 'react';
import { useNuiEvent, fetchNui } from '../hooks/useNuiEvent';

interface CrosshairState {
  visible: boolean;
  stroke?: string;
  fill?: string;
  color: string;
  size: number;
  thickness: number;
  opacity: number;
  outline: boolean;
}

const SAFE_COLOR = /^#[0-9a-f]{6}$/i;
const SAFE_PATH = /^[MLHVAZmlhvaz0-9 .,e-]*$/;
const OUTLINE = '#000000';

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const path = (value: unknown) => (typeof value === 'string' && SAFE_PATH.test(value) ? value : '');

const Crosshair: React.FC<{ hudVisible: boolean }> = ({ hudVisible }) => {
  const [state, setState] = useState<CrosshairState>({
    visible: false,
    color: '#ffffff',
    size: 100,
    thickness: 3,
    opacity: 100,
    outline: false,
  });

  useNuiEvent<CrosshairState>('crosshair:update', (data) => {
    if (data && typeof data === 'object') setState(data);
  });

  useEffect(() => {
    fetchNui('crosshairReady').catch(() => {});
  }, []);

  if (!hudVisible || !state.visible) return null;
  const stroke = path(state.stroke);
  const fill = path(state.fill);
  if (!stroke && !fill) return null;
  const color = SAFE_COLOR.test(state.color) ? state.color : '#ffffff';
  const px = Math.round((96 * clamp(state.size, 50, 200, 100)) / 100);
  const width = clamp(state.thickness, 1, 6, 3) * 0.9;

  return (
    <svg
      width={px}
      height={px}
      viewBox="-48 -48 96 96"
      style={{
        position: 'fixed',
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
        pointerEvents: 'none',
        opacity: clamp(state.opacity, 30, 100, 100) / 100,
      }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {state.outline && stroke && <path d={stroke} stroke={OUTLINE} strokeWidth={width + 2.2} />}
      {state.outline && fill && <path d={fill} fill={OUTLINE} stroke={OUTLINE} strokeWidth={2.2} />}
      {stroke && <path d={stroke} stroke={color} strokeWidth={width} />}
      {fill && <path d={fill} fill={color} />}
    </svg>
  );
};

export default Crosshair;
