import React, { useEffect, useState } from 'react';
import PlayerHUD from './components/PlayerHUD';
import WeaponHUD from './components/WeaponHUD';
import VehicleHUD from './components/VehicleHUD';
import ServerStats from './components/ServerStats';
import Crosshair from './components/Crosshair';
import { useNuiEvent, fetchNui } from './hooks/useNuiEvent';
import { ConfigData } from './types/hud';

const DEFAULT_CONFIG: ConfigData = {
  scale: 1.0,
  healthConfig: {
    LowThreshold: 40,
    CriticalThreshold: 20,
    SmoothTransition: true,
  },
  avatarConfig: {
    Enabled: true,
    Fallback: 'https://i.imgur.com/3VxgXQz.png',
  },
  weaponImagePath: 'https://cfx-nui-mp_hud/web/dist/%s.webp',
  useInventoryImages: false,
};

const App: React.FC = () => {
  const [config, setConfig] = useState<ConfigData>(DEFAULT_CONFIG);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const fit = () =>
      document.documentElement.style.setProperty(
        '--hud-fit',
        String(Math.min(1.5, Math.max(1, window.innerHeight / 1080))),
      );
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useNuiEvent<{ visible: boolean }>('hud:visible', (data) => setVisible(data.visible === true));

  useNuiEvent<ConfigData>('config:update', (data) => {
    setConfig(data);
    document.documentElement.style.setProperty('--hud-scale', data.scale.toString());
  });

  useEffect(() => {
    fetchNui('uiReady').catch(() => {});
  }, []);

  return (
    <>
      <div className="hud-container" style={{ display: visible ? undefined : 'none' }}>
        <PlayerHUD config={config} />
        <WeaponHUD config={config} />
        <VehicleHUD />
        <ServerStats />
      </div>
      <Crosshair hudVisible={visible} />
    </>
  );
};

export default App;
