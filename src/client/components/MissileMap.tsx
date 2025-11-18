import { ThreatTrack } from '../../shared/types/api';

interface MissileMapProps {
  threatTrack: ThreatTrack;
  tMinusSeconds: number;
  initialTimeSeconds: number;
}

// Convert lat/lon to equirectangular projection coordinates
// viewBox: 0 0 1000 500 (2:1 aspect ratio for equirectangular)
function latLonToXY(lat: number, lon: number): { x: number; y: number } {
  const x = ((lon + 180) * 1000) / 360;
  const y = ((90 - lat) * 500) / 180;
  return { x, y };
}

export function MissileMap({ threatTrack, tMinusSeconds, initialTimeSeconds }: MissileMapProps) {
  // Calculate progress (0 to 1)
  const progress = 1 - tMinusSeconds / initialTimeSeconds;

  // Target: Chicago (41.8°N, 87.6°W)
  const target = latLonToXY(41.8, -87.6);

  // Get all possible origins with confidence
  const origins = threatTrack.confidenceLaunchOrigin;
  const sortedOrigins = Object.entries(origins).sort((a, b) => b[1] - a[1]);
  const topOrigin = sortedOrigins[0] || ['Unknown', 1];

  // Origin locations (geographically accurate)
  const originLocations: Record<
    string,
    { lat: number; lon: number; displayName: string }
  > = {
    DPRK: { lat: 39.0, lon: 125.8, displayName: 'DPRK' }, // Pyongyang area
    Russia: { lat: 55.8, lon: 37.6, displayName: 'Russia' }, // Moscow
    China: { lat: 39.9, lon: 116.4, displayName: 'China' }, // Beijing
    Iran: { lat: 35.7, lon: 51.4, displayName: 'Iran' }, // Tehran
    USA: { lat: 38.9, lon: -77.0, displayName: 'USA' }, // Washington DC
    Unknown: { lat: 45.0, lon: 100.0, displayName: 'Unknown' },
  };

  // Calculate uncertainty based on confidence (inverse relationship)
  // Lower confidence = larger uncertainty circle
  const calculateUncertainty = (confidence: number) => {
    // Base uncertainty: 150 pixels at 0% confidence, 30 pixels at 100% confidence
    const maxUncertainty = 180;
    const minUncertainty = 25;
    return maxUncertainty - (confidence * (maxUncertainty - minUncertainty));
  };

  // Get all origins that have > 5% confidence
  const significantOrigins = sortedOrigins.filter(([_, conf]) => conf > 0.05);

  const originData = originLocations[topOrigin[0]] || originLocations.Unknown;
  const originPos = latLonToXY(originData.lat, originData.lon);

  // For trajectories from Asia to North America, they go eastward over Pacific
  // This means wrapping around the map. We'll handle this by extending past the right edge
  const isEastwardTrajectory = originPos.x > target.x + 500; // More than halfway apart

  // Calculate trajectory path - for eastward, extend beyond map edge
  let trajectoryTargetX = target.x;
  let trajectoryOriginX = originPos.x;

  if (isEastwardTrajectory) {
    // Extend target to the right (as if map continues)
    trajectoryTargetX = target.x + 1000;
  }

  // Calculate current missile position along arc (Great Circle approximation)
  const arcHeight = 80; // Height of arc for visual effect
  let currentX = trajectoryOriginX + (trajectoryTargetX - trajectoryOriginX) * progress;
  const currentY = originPos.y + (target.y - originPos.y) * progress - Math.sin(progress * Math.PI) * arcHeight;

  // Wrap current position back to map coordinates
  if (currentX > 1000) {
    currentX = currentX - 1000;
  }

  // Generate arc path for trajectory
  const generateArcPath = () => {
    const midX = (trajectoryOriginX + trajectoryTargetX) / 2;
    const midY = (originPos.y + target.y) / 2 - arcHeight;

    if (isEastwardTrajectory) {
      // Draw two segments: origin to right edge, then left edge to target
      const edgeY = originPos.y + (target.y - originPos.y) * ((1000 - trajectoryOriginX) / (trajectoryTargetX - trajectoryOriginX)) -
                    Math.sin(((1000 - trajectoryOriginX) / (trajectoryTargetX - trajectoryOriginX)) * Math.PI) * arcHeight;
      const leftEdgeY = originPos.y + (target.y - originPos.y) * ((1000 - trajectoryOriginX) / (trajectoryTargetX - trajectoryOriginX)) -
                        Math.sin(((1000 - trajectoryOriginX) / (trajectoryTargetX - trajectoryOriginX)) * Math.PI) * arcHeight;

      return `M ${trajectoryOriginX} ${originPos.y} Q ${(trajectoryOriginX + 1000) / 2} ${(originPos.y + edgeY) / 2 - arcHeight / 2} 1000 ${edgeY}
              M 0 ${leftEdgeY} Q ${target.x / 2} ${(leftEdgeY + target.y) / 2 - arcHeight / 2} ${target.x} ${target.y}`;
    }

    return `M ${trajectoryOriginX} ${originPos.y} Q ${midX} ${midY} ${target.x} ${target.y}`;
  };

  const getInterceptStatusColor = () => {
    switch (threatTrack.interceptStatus) {
      case 'success':
        return '#10b981';
      case 'failure':
        return '#ef4444';
      case 'launched':
        return '#fbbf24';
      default:
        return '#ef4444';
    }
  };

  return (
    <div className="relative w-full h-full bg-slate-950 rounded-lg border-2 border-red-900/50 overflow-hidden">
      <svg viewBox="0 0 1000 500" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
        {/* Background */}
        <defs>
          {/* Glow filters */}
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>

          {/* World map image pattern */}
          <pattern id="worldmap" x="0" y="0" width="1" height="1" patternUnits="objectBoundingBox">
            <image href="world-map.jpg" x="0" y="0" width="1000" height="500" preserveAspectRatio="xMidYMid slice" opacity="0.3" />
          </pattern>
        </defs>

        {/* Dark background with world map */}
        <rect width="1000" height="500" fill="#0a0f1a" />
        <rect width="1000" height="500" fill="url(#worldmap)" />

        {/* Grid overlay for military aesthetic */}
        <g opacity="0.15" stroke="#1e293b" strokeWidth="0.5">
          {[...Array(20)].map((_, i) => (
            <line key={`h${i}`} x1="0" y1={i * 25} x2="1000" y2={i * 25} />
          ))}
          {[...Array(40)].map((_, i) => (
            <line key={`v${i}`} x1={i * 25} y1="0" x2={i * 25} y2="500" />
          ))}
        </g>

        {/* All possible origin uncertainty zones */}
        {significantOrigins.map(([countryId, confidence]) => {
          const location = originLocations[countryId];
          if (!location) return null;

          const pos = latLonToXY(location.lat, location.lon);
          const uncertainty = calculateUncertainty(confidence);
          const isTopOrigin = countryId === topOrigin[0];
          const opacity = isTopOrigin ? 0.4 : 0.25;
          const strokeColor = isTopOrigin ? '#f59e0b' : '#94a3b8';
          const fillColor = isTopOrigin ? '#f59e0b' : '#64748b';

          return (
            <g key={countryId}>
              {/* Uncertainty circle - pulsing */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={uncertainty}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isTopOrigin ? 2.5 : 1.5}
                strokeDasharray="8,4"
                opacity={opacity}
              >
                <animate
                  attributeName="r"
                  values={`${uncertainty};${uncertainty + 15};${uncertainty}`}
                  dur="3s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values={`${opacity};${opacity * 0.6};${opacity}`}
                  dur="3s"
                  repeatCount="indefinite"
                />
              </circle>

              {/* Inner filled circle */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={uncertainty * 0.5}
                fill={fillColor}
                opacity={0.08}
              />

              {/* Center marker point */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={isTopOrigin ? 6 : 4}
                fill={strokeColor}
                filter={isTopOrigin ? "url(#glow)" : undefined}
              >
                {isTopOrigin && (
                  <animate attributeName="opacity" values="1;0.5;1" dur="1.5s" repeatCount="indefinite" />
                )}
              </circle>

              {/* Label with confidence */}
              <text
                x={pos.x}
                y={pos.y - uncertainty - 10}
                fontSize={isTopOrigin ? 11 : 9}
                fill={strokeColor}
                textAnchor="middle"
                className="font-mono font-bold"
                opacity={0.9}
              >
                {location.displayName} {Math.round(confidence * 100)}%
              </text>
            </g>
          );
        })}

        {/* Chicago target marker */}
        <g>
          <circle cx={target.x} cy={target.y} r="8" fill="#ef4444" className="animate-pulse" filter="url(#glow)" />
          <circle cx={target.x} cy={target.y} r="15" fill="none" stroke="#ef4444" strokeWidth="2" opacity="0.5">
            <animate attributeName="r" from="15" to="30" dur="1.5s" repeatCount="indefinite" />
            <animate attributeName="opacity" from="0.5" to="0" dur="1.5s" repeatCount="indefinite" />
          </circle>
          <text
            x={target.x}
            y={target.y - 25}
            fontSize="12"
            fill="#ef4444"
            textAnchor="middle"
            className="font-mono font-bold"
          >
            CHICAGO
          </text>
        </g>

        {/* Trajectory arc */}
        <path
          d={generateArcPath()}
          stroke="#dc2626"
          strokeWidth="3"
          fill="none"
          strokeDasharray="8,4"
          opacity="0.7"
          filter="url(#glow)"
        />

        {/* Missile position */}
        {progress < 1 && progress > 0 && threatTrack.interceptStatus !== 'success' && (
          <g>
            <circle cx={currentX} cy={currentY} r="8" fill="#fbbf24" filter="url(#glow)">
              <animate attributeName="r" values="8;12;8" dur="0.5s" repeatCount="indefinite" />
            </circle>
            <circle
              cx={currentX}
              cy={currentY}
              r="15"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="2"
              opacity="0.8"
            >
              <animate attributeName="r" from="15" to="30" dur="1s" repeatCount="indefinite" />
              <animate attributeName="opacity" from="0.8" to="0" dur="1s" repeatCount="indefinite" />
            </circle>

            {/* Missile trail */}
            <line
              x1={originPos.x}
              y1={originPos.y}
              x2={currentX}
              y2={currentY}
              stroke="#fbbf24"
              strokeWidth="2"
              opacity="0.3"
              strokeDasharray="3,3"
            />
          </g>
        )}

        {/* Intercept indicator */}
        {threatTrack.interceptStatus !== 'none' && (
          <g>
            <circle
              cx={currentX}
              cy={currentY}
              r="25"
              fill="none"
              stroke={getInterceptStatusColor()}
              strokeWidth="3"
            >
              <animate attributeName="r" from="25" to="40" dur="1s" repeatCount="indefinite" />
              <animate attributeName="opacity" from="1" to="0" dur="1s" repeatCount="indefinite" />
            </circle>
            {threatTrack.interceptStatus === 'success' && (
              <text
                x={currentX}
                y={currentY + 50}
                fontSize="12"
                fill="#10b981"
                textAnchor="middle"
                className="font-mono font-bold"
              >
                INTERCEPTED
              </text>
            )}
          </g>
        )}

        {/* ETA Overlay */}
        <g>
          <rect x="820" y="10" width="170" height="60" fill="#000000" opacity="0.8" rx="5" />
          <text x="835" y="30" fontSize="10" fill="#94a3b8" className="font-mono">
            ETA TO IMPACT
          </text>
          <text x="835" y="55" fontSize="24" fill="#ef4444" className="font-mono font-bold digital-display">
            {Math.floor(tMinusSeconds / 60)}:{(tMinusSeconds % 60).toString().padStart(2, '0')}
          </text>
        </g>

      </svg>
      {/* Status overlay */}
      <div className="absolute top-4 left-4 bg-black/80 rounded px-4 py-3 w-[180px]">
        <div className="text-[10px] text-slate-400 font-mono">TRACKING STATUS</div>
        <div className={`text-xs font-mono font-bold ${getInterceptStatusColor() === '#10b981' ? 'text-green-500' : getInterceptStatusColor() === '#ef4444' ? 'text-red-500' : 'text-yellow-500'}`} style={{ color: getInterceptStatusColor() }}>
          {threatTrack.interceptStatus === 'none' && 'INBOUND'}
          {threatTrack.interceptStatus === 'launched' && 'INTERCEPT ACTIVE'}
          {threatTrack.interceptStatus === 'success' && 'THREAT NEUTRALIZED'}
          {threatTrack.interceptStatus === 'failure' && 'INTERCEPT FAILED'}
        </div>
      </div>
    </div>
  );
}
