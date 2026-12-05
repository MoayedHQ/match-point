import { useEffect, useState, type ReactNode } from 'react';
import { RankEmblem } from './paint/RankEmblem';

const SAFE = /^https:\/\/cdn\.discordapp\.com\/[\w\-./]+\.png\?size=\d+$/;

interface FaceProps {
  src?: string | null;
  tier?: string;
  color?: string;
  size: number;
  fallback?: ReactNode;
}

export function Face({ src, tier, color, size, fallback }: FaceProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed || !SAFE.test(src)) {
    if (fallback !== undefined) return <>{fallback}</>;
    return tier ? <RankEmblem tier={tier} color={color ?? '#b9c2cf'} size={size} /> : null;
  }
  const badge = Math.round(size * 0.4);
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flex: 'none', width: size, height: size }}>
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        style={{ borderRadius: '50%', objectFit: 'cover', boxShadow: '0 0 0 2px rgba(236, 236, 236, 0.9)' }}
      />
      {tier && size >= 44 && (
        <span
          style={{
            position: 'absolute',
            right: -badge * 0.28,
            bottom: -badge * 0.28,
            display: 'flex',
            padding: 3,
            borderRadius: '50%',
            background: '#101010',
          }}
        >
          <RankEmblem tier={tier} color={color ?? '#b9c2cf'} size={badge} />
        </span>
      )}
    </span>
  );
}
