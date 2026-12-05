import React, { useEffect, useRef, useState } from 'react';
import { useNuiEvent } from '../hooks/useNuiEvent';
import { VehicleData } from '../types/hud';

const TOP_SPEED = 260;
const BARS = 32;
const HOT_FROM = 27;

const VehicleHUD: React.FC = () => {
  const [vehicle, setVehicle] = useState<VehicleData>({
    inVehicle: false,
    speed: 0,
    speedUnit: 'KMH',
    fuel: 100,
    gear: 'N',
  });

  useNuiEvent<VehicleData>('vehicle:update', setVehicle);

  useEffect(() => {
    document.documentElement.classList.toggle('driving', vehicle.inVehicle);
  }, [vehicle.inVehicle]);

  const target = vehicle.inVehicle ? Math.min(999, Math.max(0, vehicle.speed)) : 0;
  const [shown, setShown] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (!vehicle.inVehicle) {
      current.current = 0;
      setShown(0);
      return undefined;
    }
    let frame = 0;
    const tick = () => {
      const gap = target - current.current;
      if (Math.abs(gap) < 0.5) {
        current.current = target;
        setShown(target);
        return;
      }
      current.current += gap * 0.25;
      setShown(current.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, vehicle.inVehicle]);

  if (!vehicle.inVehicle) return null;

  const speed = Math.round(shown);
  const lit = Math.round((Math.min(shown, TOP_SPEED) / TOP_SPEED) * BARS);
  const fuel = Math.min(100, Math.max(0, vehicle.fuel));

  return (
    <div className="vehicle">
      <div className="readout">
        <b>{speed}</b>
        <span>{vehicle.speedUnit}</span>
        <em>{vehicle.gear ?? 'D'}</em>
      </div>
      <div className="scale" aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => (
          <i key={i} className={`${i >= HOT_FROM ? 'hot' : ''} ${i < lit ? 'live' : ''}`} />
        ))}
      </div>
      <div className={`fuel ${fuel <= 20 ? 'low' : ''}`}>
        <span style={{ transform: `scaleX(${fuel / 100})` }} />
      </div>
    </div>
  );
};

export default VehicleHUD;
