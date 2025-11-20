import { useRef, useMemo } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { OrbitControls, Sphere, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  ThreatTrack,
  NuclearAuthentication,
  Missile,
  InterceptBase,
  InterceptZone,
} from '../../shared/types/api';

interface USLaunch {
  id: string;
  target: string;
  launchedAt: number;
  launchedAtTMinus: number;
  timeToImpact: number;
}

interface InterceptLaunch {
  id: string;
  launchedAt: number;
  launchedAtTMinus: number;
  timeToImpact: number;
  status: 'inFlight' | 'success' | 'failure';
  threatTrackId: string;
}

interface Globe3DProps {
  threatTrack: ThreatTrack;
  tMinusSeconds: number;
  initialTimeSeconds: number;
  nuclearAuth: NuclearAuthentication;
  usLaunches?: USLaunch[];
  interceptLaunches?: InterceptLaunch[];
  missiles?: Missile[]; // V3 unified missile tracking
  interceptBases?: InterceptBase[]; // GBI/THAAD bases
  interceptZones?: InterceptZone[]; // Active intercept zones
}

// Convert lat/lon to 3D coordinates on a sphere
function latLonToVector3(lat: number, lon: number, radius: number = 2): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);

  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);

  return new THREE.Vector3(x, y, z);
}

// Create an arc between two points
function createArc(start: THREE.Vector3, end: THREE.Vector3, segments: number = 50): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;

    // Interpolate between start and end
    const point = new THREE.Vector3().lerpVectors(start, end, t);

    // Push the point outward to create an arc
    const height = Math.sin(t * Math.PI) * 0.5; // Arc height
    point.normalize().multiplyScalar(2 + height);

    points.push(point);
  }

  return points;
}

// Create a circle on the globe surface representing an intercept zone
function createInterceptZoneCircle(
  centerLat: number,
  centerLon: number,
  radiusKm: number,
  segments: number = 64
): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const earthRadiusKm = 6371;
  const globeRadius = 2; // Our 3D globe radius

  // Angular radius in radians
  const angularRadius = radiusKm / earthRadiusKm;

  for (let i = 0; i <= segments; i++) {
    const bearing = (i / segments) * Math.PI * 2;

    // Calculate point on circle using spherical geometry
    const centerLatRad = (centerLat * Math.PI) / 180;
    const centerLonRad = (centerLon * Math.PI) / 180;

    const lat = Math.asin(
      Math.sin(centerLatRad) * Math.cos(angularRadius) +
        Math.cos(centerLatRad) * Math.sin(angularRadius) * Math.cos(bearing)
    );

    const lon =
      centerLonRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularRadius) * Math.cos(centerLatRad),
        Math.cos(angularRadius) - Math.sin(centerLatRad) * Math.sin(lat)
      );

    const latDeg = (lat * 180) / Math.PI;
    const lonDeg = (lon * 180) / Math.PI;

    const point = latLonToVector3(latDeg, lonDeg, globeRadius + 0.01); // Slightly above surface
    points.push(point);
  }

  return points;
}

function MissileMarker({ position, color, label }: { position: THREE.Vector3; color: string; label: string }) {
  return (
    <group position={position}>
      <Sphere args={[0.05, 16, 16]}>
        <meshBasicMaterial color={color} />
      </Sphere>
      <sprite scale={[0.5, 0.2, 1]} position={[0, 0.15, 0]}>
        <spriteMaterial color={color} />
      </sprite>
    </group>
  );
}

function GlobeContent({
  threatTrack,
  tMinusSeconds,
  initialTimeSeconds,
  nuclearAuth,
  usLaunches,
  interceptLaunches,
  missiles,
  interceptBases,
  interceptZones,
}: Globe3DProps) {
  const globeRef = useRef<THREE.Mesh>(null);

  // Load Earth texture
  const earthTexture = useLoader(THREE.TextureLoader, '/earth-texture.jpg');

  // No auto-rotation - user can rotate manually with OrbitControls

  // Get origin data
  const origins = threatTrack.confidenceLaunchOrigin;
  const topOrigin = Object.entries(origins).sort((a, b) => b[1] - a[1])[0] || ['Unknown', 1];

  const originLocations: Record<string, { lat: number; lon: number }> = {
    DPRK: { lat: 39.0, lon: 125.8 },
    Russia: { lat: 55.8, lon: 37.6 },
    China: { lat: 39.9, lon: 116.4 },
    Iran: { lat: 35.7, lon: 51.4 },
    Unknown: { lat: 45.0, lon: 100.0 },
  };

  const originData = originLocations[topOrigin[0]] || originLocations.Unknown;
  const targetData = { lat: 41.8, lon: -87.6 }; // Chicago

  // Calculate 3D positions
  const originPos = useMemo(() => latLonToVector3(originData.lat, originData.lon), [originData]);
  const targetPos = useMemo(() => latLonToVector3(targetData.lat, targetData.lon), []);

  // Create missile arc
  const arcPoints = useMemo(() => createArc(originPos, targetPos), [originPos, targetPos]);

  // Calculate current missile position - updates every second with tMinusSeconds
  const progress = 1 - tMinusSeconds / initialTimeSeconds;
  const currentPointIndex = Math.floor(progress * (arcPoints.length - 1));
  const currentPos = arcPoints[currentPointIndex] || originPos;

  return (
    <>
      {/* Brighter ambient light */}
      <ambientLight intensity={0.8} />

      {/* Directional light (sun) */}
      <directionalLight position={[5, 3, 5]} intensity={1.2} />

      {/* Additional fill light */}
      <directionalLight position={[-5, -3, -5]} intensity={0.5} />

      {/* Globe with Earth texture */}
      <Sphere ref={globeRef} args={[2, 64, 64]}>
        <meshStandardMaterial
          map={earthTexture}
          roughness={0.6}
          metalness={0.1}
        />
      </Sphere>

      {/* Military-style grid lines overlay */}
      <Sphere args={[2.02, 32, 32]}>
        <meshBasicMaterial
          color="#00ffff"
          wireframe={true}
          opacity={0.08}
          transparent
        />
      </Sphere>

      {/* ICBM Trajectory with Intercept Window Visualization */}
      {(() => {
        // Calculate the different phases of the trajectory
        const boostPhaseEnd = 0.05; // 5% - end of boost phase
        const terminalPhaseStart = 0.9; // 90% - start of terminal phase

        const boostEndIndex = Math.floor(boostPhaseEnd * arcPoints.length);
        const terminalStartIndex = Math.floor(terminalPhaseStart * arcPoints.length);

        // Boost phase (0-5%): Red, no intercept possible
        const boostPhasePoints = arcPoints.slice(0, boostEndIndex);
        const boostGeometry = boostPhasePoints.length > 1
          ? new THREE.BufferGeometry().setFromPoints(boostPhasePoints)
          : null;

        // Midcourse phase (5%-90%): Green/Cyan, intercept possible
        const midcoursePoints = arcPoints.slice(boostEndIndex, terminalStartIndex);
        const midcourseGeometry = midcoursePoints.length > 1
          ? new THREE.BufferGeometry().setFromPoints(midcoursePoints)
          : null;

        // Terminal phase (90%-100%): Red, too late for GBI
        const terminalPhasePoints = arcPoints.slice(terminalStartIndex);
        const terminalGeometry = terminalPhasePoints.length > 1
          ? new THREE.BufferGeometry().setFromPoints(terminalPhasePoints)
          : null;

        // Trail: from origin to current position (where missile has been)
        const trailPoints = arcPoints.slice(0, currentPointIndex + 1);
        const trailGeometry = trailPoints.length > 1
          ? new THREE.BufferGeometry().setFromPoints(trailPoints)
          : null;

        return (
          <>
            {/* Boost phase - Red, no intercept */}
            {boostGeometry && (
              <line geometry={boostGeometry}>
                <lineBasicMaterial color="#ff4444" opacity={0.3} transparent linewidth={2} />
              </line>
            )}

            {/* Midcourse phase - Cyan/Green, intercept window */}
            {midcourseGeometry && (
              <line geometry={midcourseGeometry}>
                <lineBasicMaterial color="#00ffff" opacity={0.4} transparent linewidth={2} />
              </line>
            )}

            {/* Terminal phase - Red, too late */}
            {terminalGeometry && (
              <line geometry={terminalGeometry}>
                <lineBasicMaterial color="#ff4444" opacity={0.3} transparent linewidth={2} />
              </line>
            )}

            {/* Trail: Bright line showing where missile has traveled */}
            {trailGeometry && (
              <line geometry={trailGeometry}>
                <lineBasicMaterial color="#ff0000" opacity={0.8} transparent linewidth={3} />
              </line>
            )}
          </>
        );
      })()}

      {/* Intercept Zones - Green circles around GBI bases */}
      {interceptBases?.map((base) => {
        const zone = interceptZones?.find((z) => z.baseId === base.id);
        if (!zone) return null;

        const zonePoints = createInterceptZoneCircle(base.location.lat, base.location.lon, zone.radius);
        const zoneGeometry = new THREE.BufferGeometry().setFromPoints(zonePoints);

        // Green if can intercept, grey if passed/inactive
        const zoneColor = zone.canIntercept ? '#00ff00' : '#666666';
        const zoneOpacity = zone.canIntercept ? 0.4 : 0.2;

        return (
          <group key={base.id}>
            {/* Zone circle */}
            <line geometry={zoneGeometry}>
              <lineBasicMaterial color={zoneColor} opacity={zoneOpacity} transparent linewidth={2} />
            </line>

            {/* Base marker */}
            <group position={latLonToVector3(base.location.lat, base.location.lon, 2.03)}>
              <Sphere args={[0.04, 16, 16]}>
                <meshBasicMaterial color={zone.canIntercept ? '#00ff00' : '#666666'} />
              </Sphere>
            </group>
          </group>
        );
      })}

      {/* OLD TRAJECTORY SYSTEM - DISABLED (V3 unified system used instead) */}

      {/* US Nuclear Launches - GREEN trajectories */}
      {usLaunches?.map((launch) => {
        const targetLocations: Record<string, { lat: number; lon: number }> = {
          Russia: { lat: 55.8, lon: 37.6 },
          China: { lat: 39.9, lon: 116.4 },
          DPRK: { lat: 39.0, lon: 125.8 },
          Iran: { lat: 35.7, lon: 51.4 },
        };

        const usLaunchSite = { lat: 38.8, lon: -104.8 }; // Colorado Springs (NORAD)
        const launchTarget = targetLocations[launch.target] || targetLocations.Russia;

        const usOriginPos = latLonToVector3(usLaunchSite.lat, usLaunchSite.lon);
        const usTargetPos = latLonToVector3(launchTarget.lat, launchTarget.lon);
        const usArcPoints = createArc(usOriginPos, usTargetPos, 50);

        // Calculate progress (0 to 1)
        const usProgress = 1 - (launch.timeToImpact / 1800); // 1800 seconds = 30 min

        // Current missile position along the arc
        const usMissileIndex = Math.floor(usProgress * (usArcPoints.length - 1));
        const usMissilePos = usArcPoints[usMissileIndex] || usOriginPos;

        return (
          <group key={launch.id}>
            {/* Green trajectory arc */}
            <Line
              points={usArcPoints}
              color="#00ff00"
              lineWidth={2.5}
            />

            {/* US origin marker */}
            <group position={usOriginPos}>
              <Sphere args={[0.06, 16, 16]}>
                <meshBasicMaterial color="#00ff00" />
              </Sphere>
            </group>

            {/* Missile in flight */}
            {usProgress > 0 && usProgress < 1 && (
              <group position={usMissilePos}>
                <Sphere args={[0.06, 16, 16]}>
                  <meshBasicMaterial color="#00ff00" />
                </Sphere>
              </group>
            )}
          </group>
        );
      })}

      {/* Intercept Launches - CYAN trajectories from Fort Greely, Alaska */}
      {interceptLaunches?.map((intercept) => {
        // Fort Greely, Alaska - GBI launch site
        const fortGreely = { lat: 64.0, lon: -145.7 };

        // Calculate intercept point - aim for current missile position
        const interceptOriginPos = latLonToVector3(fortGreely.lat, fortGreely.lon);

        // Target is the current position of the incoming threat
        // For simplicity, use the current missile position on its arc
        const interceptTargetPos = currentPos;

        const interceptArcPoints = createArc(interceptOriginPos, interceptTargetPos, 50);

        // Calculate progress (0 to 1) - intercepts start at 90 seconds
        const interceptProgress = 1 - (intercept.timeToImpact / 90);

        // Current interceptor position along the arc
        const interceptMissileIndex = Math.floor(interceptProgress * (interceptArcPoints.length - 1));
        const interceptMissilePos = interceptArcPoints[interceptMissileIndex] || interceptOriginPos;

        // Color based on status
        let interceptColor = '#00ffff'; // Cyan for in-flight
        if (intercept.status === 'success') interceptColor = '#00ff00'; // Green for success
        if (intercept.status === 'failure') interceptColor = '#ff0000'; // Red for failure

        return (
          <group key={intercept.id}>
            {/* Cyan/Blue trajectory arc */}
            <Line
              points={interceptArcPoints}
              color={interceptColor}
              lineWidth={2.0}
              opacity={0.7}
              transparent
            />

            {/* Fort Greely origin marker */}
            <group position={interceptOriginPos}>
              <Sphere args={[0.05, 16, 16]}>
                <meshBasicMaterial color="#00ffff" />
              </Sphere>
            </group>

            {/* Interceptor missile in flight */}
            {intercept.status === 'inFlight' && interceptProgress > 0 && interceptProgress < 1 && (
              <group position={interceptMissilePos}>
                <Sphere args={[0.05, 16, 16]}>
                  <meshBasicMaterial color="#00ffff" />
                </Sphere>
              </group>
            )}
          </group>
        );
      })}

      {/* V3 UNIFIED MISSILE RENDERING */}
      {missiles?.map((missile) => {
        // Skip missiles that have impacted or failed
        if (missile.status === 'impacted' || missile.status === 'failed') {
          return null;
        }

        // Determine color based on missile type and country
        let missileColor = '#ff0000'; // Default red for threats
        let trajectoryColor = '#ff0000';

        if (missile.type === 'intercept') {
          missileColor = '#00ff00'; // Green for intercepts
          trajectoryColor = '#00ff00';
        } else if (missile.type === 'nuclear_strike') {
          missileColor = '#00ff00'; // Green for US nuclear strikes
          trajectoryColor = '#00ff00';
        } else if (missile.type === 'threat') {
          // Color by country if known
          if (missile.country === 'Russia') {
            missileColor = '#ff6666'; // Light red
            trajectoryColor = '#ff6666';
          } else if (missile.country === 'China') {
            missileColor = '#ff9999'; // Lighter red
            trajectoryColor = '#ff9999';
          } else if (missile.country === 'DPRK') {
            missileColor = '#ff3333'; // Bright red
            trajectoryColor = '#ff3333';
          }
        }

        // If intercepted, change color
        if (missile.status === 'intercepted') {
          missileColor = '#888888'; // Gray for intercepted
          trajectoryColor = '#888888';
        }

        // Calculate 3D positions
        const missileOriginPos = latLonToVector3(missile.origin.lat, missile.origin.lon);
        const missileTargetPos = latLonToVector3(missile.target.lat, missile.target.lon);

        // Check if origin has uncertainty
        const hasUncertainty = missile.origin.uncertainty && missile.origin.uncertainty > 0;

        // Create full trajectory from origin to target for uncertain missiles
        // For uncertain origins, we'll create the full arc but only show the visible portion
        const fullArcPoints = createArc(missileOriginPos, missileTargetPos, 50);

        // Calculate current progress in the flight
        // Assume 25 minute total flight time, simulation starts at least 5 minutes in
        const TOTAL_FLIGHT_MINUTES = 25;
        const MIN_ELAPSED_MINUTES = 5;
        const totalFlightSeconds = TOTAL_FLIGHT_MINUTES * 60; // 1500 seconds
        const minElapsedSeconds = MIN_ELAPSED_MINUTES * 60; // 300 seconds

        // Calculate time elapsed (at least 5 minutes)
        const timeElapsed = Math.max(totalFlightSeconds - missile.timeToImpact, minElapsedSeconds);
        const missileProgress = timeElapsed / totalFlightSeconds;

        // Current missile position along the full arc
        const missilePosIndex = Math.floor(missileProgress * (fullArcPoints.length - 1));
        const missileCurrentPos = fullArcPoints[missilePosIndex] || missileOriginPos;

        // For uncertain origins, create visible trajectory from current position to target
        // This shows we only detected it partway through its flight
        let missileArcPoints;
        if (hasUncertainty) {
          // Slice the arc from current position to target
          missileArcPoints = fullArcPoints.slice(missilePosIndex);
        } else {
          // Normal trajectory: show full arc from surface to surface
          missileArcPoints = fullArcPoints;
        }

        return (
          <group key={missile.id}>
            {/* Trajectory arc */}
            <Line
              points={missileArcPoints}
              color={trajectoryColor}
              lineWidth={2.5}
              transparent
              opacity={missile.status === 'intercepted' ? 0.3 : 0.8}
            />

            {/* Origin marker */}
            {hasUncertainty ? (
              // Show large uncertainty region as a spherical cap on Earth's surface
              (() => {
                // Create a spherical cap that follows Earth's curvature
                // The cap is centered at the origin position and covers a large radius

                // Convert uncertainty radius (km) to angular size
                // 2000km uncertainty ≈ 18 degrees on Earth's surface
                const uncertaintyDegrees = 18; // covers Russia/China/DPRK region
                const thetaLength = (uncertaintyDegrees * Math.PI) / 180;

                // Create rotation to orient the cap toward the origin position
                // The spherical cap by default is at the north pole (pointing up on Y axis)
                // We need to rotate it to point toward missileOriginPos
                const surfaceNormal = missileOriginPos.clone().normalize();
                const defaultUp = new THREE.Vector3(0, 1, 0);

                // Create quaternion that rotates from default up to surface normal
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(defaultUp, surfaceNormal);

                // Convert to Euler for the rotation prop
                const euler = new THREE.Euler().setFromQuaternion(quaternion);

                return (
                  <group>
                    {/* Spherical cap following Earth's curvature */}
                    <mesh
                      rotation={euler}
                      position={[0, 0, 0]}
                    >
                      <sphereGeometry
                        args={[
                          2.01, // Slightly above Earth's surface (radius 2)
                          64, // width segments
                          64, // height segments
                          0, // phiStart
                          Math.PI * 2, // phiLength (full circle)
                          0, // thetaStart
                          thetaLength // thetaLength (size of cap)
                        ]}
                      />
                      <meshBasicMaterial
                        color={trajectoryColor}
                        transparent
                        opacity={0.3}
                        side={THREE.DoubleSide}
                      />
                    </mesh>
                  </group>
                );
              })()
            ) : (
              // Precise origin point
              (() => {
                // Surface normal for proper ring orientation
                const surfaceNormal = missileOriginPos.clone().normalize();
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), surfaceNormal);
                const euler = new THREE.Euler().setFromQuaternion(quaternion);

                return (
                  <group position={missileOriginPos}>
                    <Sphere args={[0.06, 16, 16]}>
                      <meshBasicMaterial color={trajectoryColor} />
                    </Sphere>
                    {/* Small pulsing ring */}
                    <mesh rotation={euler}>
                      <ringGeometry args={[0.08, 0.1, 32]} />
                      <meshBasicMaterial color={trajectoryColor} transparent opacity={0.4} />
                    </mesh>
                  </group>
                );
              })()
            )}

            {/* Target marker */}
            {(() => {
              // Surface normal for proper ring orientation at target
              const targetSurfaceNormal = missileTargetPos.clone().normalize();
              const targetQuaternion = new THREE.Quaternion();
              targetQuaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), targetSurfaceNormal);
              const targetEuler = new THREE.Euler().setFromQuaternion(targetQuaternion);

              return (
                <group position={missileTargetPos}>
                  <Sphere args={[0.06, 16, 16]}>
                    <meshBasicMaterial color={trajectoryColor} />
                  </Sphere>
                  <mesh rotation={targetEuler}>
                    <ringGeometry args={[0.08, 0.1, 32]} />
                    <meshBasicMaterial color={trajectoryColor} transparent opacity={0.4} />
                  </mesh>
                </group>
              );
            })()}

            {/* Missile in flight */}
            {missile.status === 'inFlight' && missileProgress > 0 && missileProgress < 1 && (
              <group position={missileCurrentPos}>
                <Sphere args={[0.06, 16, 16]}>
                  <meshBasicMaterial color={missileColor} />
                </Sphere>
              </group>
            )}
          </group>
        );
      })}

      {/* Orbit controls for rotation - target set to center the trajectory */}
      <OrbitControls
        enablePan={false}
        enableZoom={true}
        minDistance={3}
        maxDistance={10}
        autoRotate={false}
        target={[0, 0, 0]}
      />
    </>
  );
}

export function Globe3D(props: Globe3DProps) {
  // Calculate camera position to show the full arc
  // Position camera to show Pacific trajectory centered in viewport
  // Camera looks from the side/above to show the arc clearly
  const minutes = Math.floor(props.tMinusSeconds / 60);
  const seconds = props.tMinusSeconds % 60;
  const formatDigit = (num: number) => num.toString().padStart(2, '0');

  return (
    <div className="relative w-full h-full bg-black rounded-lg border border-cyan-900/30 overflow-hidden">
      {/* Scan line effect overlay */}
      <div className="absolute inset-0 pointer-events-none z-20" style={{
        background: 'repeating-linear-gradient(0deg, rgba(0, 255, 255, 0.03) 0px, rgba(0, 255, 255, 0.03) 1px, transparent 1px, transparent 2px)',
      }}></div>

      {/* Corner brackets for military UI feel */}
      <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-cyan-500/50"></div>
      <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-cyan-500/50"></div>
      <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-cyan-500/50"></div>
      <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-cyan-500/50"></div>

      <Canvas camera={{ position: [0, 3, 6], fov: 45 }}>
        <GlobeContent {...props} />
      </Canvas>

      {/* Timer overlay - right side */}
      <div className="absolute top-4 right-4 bg-black/90 rounded px-3 py-2 border border-cyan-900/50 backdrop-blur-sm">
        <div className="text-xs text-cyan-400/80 font-mono mb-1">TIME TO IMPACT</div>
        <div className="text-2xl md:text-3xl font-mono font-bold text-red-500 seven-segment">
          {formatDigit(minutes)}:{formatDigit(seconds)}
        </div>
      </div>

      {/* Status overlay */}
      <div className="absolute bottom-4 right-4 bg-black/90 rounded px-3 py-2 border border-cyan-900/50 backdrop-blur-sm">
        <div className="text-xs text-cyan-400/80 font-mono mb-1">TRACKING STATUS</div>
        <div className="text-sm font-mono font-bold text-red-500">
          {props.threatTrack.interceptStatus === 'none' && 'INBOUND'}
          {props.threatTrack.interceptStatus === 'launched' && 'INTERCEPT ACTIVE'}
          {props.threatTrack.interceptStatus === 'success' && 'THREAT NEUTRALIZED'}
          {props.threatTrack.interceptStatus === 'failure' && 'INTERCEPT FAILED'}
        </div>
      </div>


      {/* Origin info overlay
      <div className="absolute top-4 left-4 bg-black/90 rounded px-3 py-2 border border-cyan-900/50 backdrop-blur-sm">
        <div className="text-xs text-cyan-400/80 font-mono mb-1">LAUNCH ORIGIN</div>
        <div className="text-sm font-mono font-bold text-amber-400">
          {Object.entries(props.threatTrack.confidenceLaunchOrigin)
            .sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown'}{' '}
          {Math.round(
            (Object.entries(props.threatTrack.confidenceLaunchOrigin)
              .sort((a, b) => b[1] - a[1])[0]?.[1] || 0) * 100
          )}%
        </div>
      </div> */}

      {/* CSS for seven-segment display effect */}
      <style>{`
        .seven-segment {
          text-shadow:
            0 0 2px currentColor,
            0 0 4px currentColor,
            0 0 8px rgba(239, 68, 68, 0.5);
          font-feature-settings: 'tnum';
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.15em;
        }
      `}</style>
    </div>
  );
}
