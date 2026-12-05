import React, { useState } from 'react';
import { useNuiEvent } from '../hooks/useNuiEvent';

const ServerStats: React.FC = () => {
  const [stats, setStats] = useState<{ online: number; time: string }>({ online: 0, time: '00:00' });

  useNuiEvent<{ online: number; time: string }>('stats:update', setStats);

  return (
    <div className="stats">
      <div className="tag">
        <span>Time</span>
        <b>{stats.time}</b>
      </div>
      <div className="tag">
        <span>Online</span>
        <b>{stats.online}</b>
      </div>
    </div>
  );
};

export default ServerStats;
