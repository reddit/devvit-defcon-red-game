import { useRef, useMemo, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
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

// Create an arc between two points (parabolic - for ICBMs)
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

// Create an interceptor arc that goes from surface UP to intercept altitude
// Unlike regular arcs, this one ends at altitude (where interception happens in midcourse)
function createInterceptorArc(start: THREE.Vector3, end: THREE.Vector3, segments: number = 30): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];

  // Intercept happens at high altitude (midcourse phase)
  const interceptAltitude = 0.35; // Height above globe surface where intercept occurs

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;

    // Interpolate between start and end positions
    const point = new THREE.Vector3().lerpVectors(start, end, t);

    // Height increases from 0 (surface) to interceptAltitude
    // This represents the GBI climbing to meet the threat
    const height = t * interceptAltitude;
    point.normalize().multiplyScalar(2 + height);

    points.push(point);
  }

  return points;
}

// Calculate great circle distance between two lat/lon points (matches server calculation)
function calculateGreatCircleDistance(
  point1: { lat: number; lon: number },
  point2: { lat: number; lon: number }
): number {
  const R = 6371; // Earth radius in km
  const lat1 = (point1.lat * Math.PI) / 180;
  const lat2 = (point2.lat * Math.PI) / 180;
  const deltaLat = ((point2.lat - point1.lat) * Math.PI) / 180;
  const deltaLon = ((point2.lon - point1.lon) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

// Convert a 3D point on the globe back to lat/lon
function vector3ToLatLon(point: THREE.Vector3, radius: number = 2): { lat: number; lon: number } {
  // Normalize the point to the globe surface
  const normalized = point.clone().normalize().multiplyScalar(radius);

  const y = normalized.y;
  const x = normalized.x;
  const z = normalized.z;

  // Calculate latitude from y component
  const lat = 90 - (Math.acos(y / radius) * 180 / Math.PI);

  // Calculate longitude from x and z components
  let lon = Math.atan2(z, -x) * 180 / Math.PI - 180;

  // Normalize longitude to -180 to 180
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;

  return { lat, lon };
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

// Component to track base label positions and call callback
function BaseLabelTracker({
  interceptBases,
  onLabelsUpdate,
}: {
  interceptBases?: InterceptBase[];
  onLabelsUpdate: (labels: Array<{ name: string; x: number; y: number; z: number }>) => void;
}) {
  const { camera, size } = useThree();

  useFrame(() => {
    if (!interceptBases) return;

    const newLabels = interceptBases.map((base) => {
      const position = latLonToVector3(base.location.lat, base.location.lon, 2.15);
      const vector = position.clone().project(camera);

      const x = (vector.x * 0.5 + 0.5) * size.width;
      const y = (-(vector.y * 0.5) + 0.5) * size.height;

      return {
        name: base.name.split(',')[0],
        x,
        y,
        z: vector.z, // For depth testing
      };
    });

    onLabelsUpdate(newLabels);
  });

  return null;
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
  onLabelsUpdate,
}: Globe3DProps & { onLabelsUpdate: (labels: Array<{ name: string; x: number; y: number; z: number }>) => void }) {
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
        // Find the threat missile to use its exact arc
        const threatMissile = missiles?.find((m) => m.type === 'threat' && m.status === 'inFlight');
        if (!threatMissile) return null;

        // Calculate the same arc as V3 missile system
        const missileOriginPos = latLonToVector3(threatMissile.origin.lat, threatMissile.origin.lon);
        const missileTargetPos = latLonToVector3(threatMissile.target.lat, threatMissile.target.lon);
        const missileArcPoints = createArc(missileOriginPos, missileTargetPos, 50);

        // Calculate intercept window using the same logic as the server:
        // 1. Check if in midcourse phase (5% to 90% of flight)
        // 2. Check if within great circle distance of base
        const boostPhaseEnd = 0.05;
        const terminalPhaseStart = 0.9;

        // For each point on the arc, check if it's interceptable
        const interceptableSegments: Array<{ points: THREE.Vector3[] }> = [];
        let currentSegment: THREE.Vector3[] = [];

        missileArcPoints.forEach((point, index) => {
          const progress = index / (missileArcPoints.length - 1);

          // Check if in midcourse phase (matches server's isInMidcoursePhase)
          const inMidcourse = progress >= boostPhaseEnd && progress <= terminalPhaseStart;

          if (!inMidcourse) {
            // Not in midcourse - save current segment if any and start fresh
            if (currentSegment.length > 0) {
              interceptableSegments.push({ points: [...currentSegment] });
              currentSegment = [];
            }
            return;
          }

          // Get the lat/lon from the actual 3D arc point (follows great circle path)
          const pointLatLon = vector3ToLatLon(point);

          // Check if point is within range of any base using great circle distance
          // (matches server's calculateInterceptZones logic)
          let withinRange = false;
          if (interceptBases && interceptBases.length > 0) {
            for (const base of interceptBases) {
              const distanceKm = calculateGreatCircleDistance(
                { lat: base.location.lat, lon: base.location.lon },
                pointLatLon
              );

              if (distanceKm <= base.maxRange && base.availableInterceptors > 0) {
                withinRange = true;
                break;
              }
            }
          }

          if (withinRange) {
            currentSegment.push(point);
          } else {
            // Not in range - save current segment if any
            if (currentSegment.length > 0) {
              interceptableSegments.push({ points: [...currentSegment] });
              currentSegment = [];
            }
          }
        });

        // Don't forget the last segment
        if (currentSegment.length > 0) {
          interceptableSegments.push({ points: currentSegment });
        }

        // Find first and last intercept points for range indicator lines
        let firstInterceptPoint: THREE.Vector3 | null = null;
        let lastInterceptPoint: THREE.Vector3 | null = null;

        if (interceptableSegments.length > 0) {
          const firstSegment = interceptableSegments[0];
          const lastSegment = interceptableSegments[interceptableSegments.length - 1];

          if (firstSegment.points.length > 0) {
            firstInterceptPoint = firstSegment.points[0];
          }
          if (lastSegment.points.length > 0) {
            lastInterceptPoint = lastSegment.points[lastSegment.points.length - 1];
          }
        }

        return (
          <>
            {/* Intercept windows - bright green sections overlaying the trajectory arc */}
            {interceptableSegments.map((segment, idx) => {
              if (segment.points.length < 2) return null;
              const segmentGeometry = new THREE.BufferGeometry().setFromPoints(segment.points);

              return (
                <group key={`intercept-segment-${idx}`}>
                  {/* Main intercept window line - thick and bright */}
                  <line geometry={segmentGeometry}>
                    <lineBasicMaterial color="#00ff00" opacity={1.0} transparent linewidth={10} />
                  </line>
                  {/* Outer glow effect for emphasis */}
                  <line geometry={segmentGeometry}>
                    <lineBasicMaterial color="#00ff00" opacity={0.5} transparent linewidth={16} />
                  </line>
                </group>
              );
            })}

            {/* Range indicator lines from Fort Greely to intercept entry/exit points */}
            {interceptBases && interceptBases.length > 0 && firstInterceptPoint && lastInterceptPoint && (
              <>
                {/* Line to first intercept point (entry) */}
                <Line
                  points={[
                    latLonToVector3(interceptBases[0].location.lat, interceptBases[0].location.lon, 2.03),
                    firstInterceptPoint
                  ]}
                  color="#00ff00"
                  lineWidth={1}
                  opacity={0.4}
                  transparent
                  dashed
                  dashScale={50}
                  dashSize={0.05}
                  gapSize={0.05}
                />
                {/* Line to last intercept point (exit) */}
                <Line
                  points={[
                    latLonToVector3(interceptBases[0].location.lat, interceptBases[0].location.lon, 2.03),
                    lastInterceptPoint
                  ]}
                  color="#00ff00"
                  lineWidth={1}
                  opacity={0.4}
                  transparent
                  dashed
                  dashScale={50}
                  dashSize={0.05}
                  gapSize={0.05}
                />
              </>
            )}
          </>
        );
      })()}

      {/* Intercept Zones - Circles around GBI bases */}
      {interceptBases?.map((base) => {
        const zone = interceptZones?.find((z) => z.baseId === base.id);
        if (!zone) return null;

        const zonePoints = createInterceptZoneCircle(base.location.lat, base.location.lon, zone.radius);
        const zoneGeometry = new THREE.BufferGeometry().setFromPoints(zonePoints);

        // Zone color: green if can intercept, grey if passed/inactive
        const zoneColor = zone.canIntercept ? '#00ff00' : '#666666';
        const zoneOpacity = zone.canIntercept ? 0.4 : 0.2;

        // Calculate position for base marker
        const basePosition = latLonToVector3(base.location.lat, base.location.lon, 2.03);

        return (
          <group key={base.id}>
            {/* Zone circle */}
            <line geometry={zoneGeometry}>
              <lineBasicMaterial color={zoneColor} opacity={zoneOpacity} transparent linewidth={2} />
            </line>

            {/* Base marker - always green */}
            <group position={basePosition}>
              <Sphere args={[0.05, 16, 16]}>
                <meshBasicMaterial color="#00ff00" />
              </Sphere>
              {/* Pulsing ring around base */}
              <Sphere args={[0.08, 16, 16]}>
                <meshBasicMaterial color="#00ff00" transparent opacity={0.3} />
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

      {/* Intercept Launches - REMOVED: Now using V3 unified missile system */}

      {/* V3 UNIFIED MISSILE RENDERING */}
      {missiles?.map((missile) => {
        // Skip missiles that have impacted, failed, or been intercepted
        // Intercepted missiles should not show a secondary arc - the main ICBM arc already shows the path
        if (missile.status === 'impacted' || missile.status === 'failed' || missile.status === 'intercepted') {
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

        // Calculate 3D positions
        const missileOriginPos = latLonToVector3(missile.origin.lat, missile.origin.lon);
        const missileTargetPos = latLonToVector3(missile.target.lat, missile.target.lon);

        // Check if origin has uncertainty
        const hasUncertainty = missile.origin.uncertainty && missile.origin.uncertainty > 0;

        // Create trajectory arc - different shape for interceptors vs ICBMs
        let fullArcPoints: THREE.Vector3[];
        if (missile.type === 'intercept') {
          // Interceptors go UP from surface to intercept altitude
          fullArcPoints = createInterceptorArc(missileOriginPos, missileTargetPos, 30);
        } else {
          // ICBMs follow parabolic arc from surface to surface
          fullArcPoints = createArc(missileOriginPos, missileTargetPos, 50);
        }

        // Calculate current progress in the flight using the missile's actual totalFlightTime
        const totalFlightSeconds = missile.totalFlightTime;

        // Calculate time elapsed based on remaining time
        const timeElapsed = totalFlightSeconds - missile.timeToImpact;
        const missileProgress = Math.max(0, Math.min(1, timeElapsed / totalFlightSeconds));

        // Current missile position along the full arc
        const missilePosIndex = Math.floor(missileProgress * (fullArcPoints.length - 1));
        const missileCurrentPos = fullArcPoints[missilePosIndex] || missileOriginPos;

        // Determine which portion of the arc to show
        let missileArcPoints;
        if (missile.type === 'intercept') {
          // For interceptors, show full arc from origin to intercept point (ends at altitude)
          // The arc already ends at the intercept point, so show from current position to end
          missileArcPoints = fullArcPoints.slice(missilePosIndex);
        } else if (hasUncertainty) {
          // For threats with uncertain origin, show from current position to target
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
              lineWidth={missile.type === 'intercept' ? 1.5 : 2.5}
              transparent
              opacity={missile.type === 'intercept' ? 0.6 : 0.8}
            />

            {/* Origin marker - skip for intercept missiles */}
            {missile.type !== 'intercept' && hasUncertainty ? (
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
            ) : missile.type !== 'intercept' ? (
              // Precise origin point - skip for intercept missiles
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
            ) : null}

            {/* Target marker - skip for intercept missiles (they intercept in space, not on ground) */}
            {missile.type !== 'intercept' && (() => {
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

            {/* Missile in flight - show marker for all in-flight missiles */}
            {missile.status === 'inFlight' && missileProgress >= 0 && missileProgress < 1 && (
              <group position={missileCurrentPos}>
                {/* Main missile marker */}
                <Sphere args={[missile.type === 'intercept' ? 0.04 : 0.06, 16, 16]}>
                  <meshBasicMaterial color={missileColor} />
                </Sphere>
                {/* Glow effect for intercept missiles */}
                {missile.type === 'intercept' && (
                  <Sphere args={[0.08, 16, 16]}>
                    <meshBasicMaterial color="#00ff00" transparent opacity={0.3} />
                  </Sphere>
                )}
              </group>
            )}
          </group>
        );
      })}

      {/* Base label tracker */}
      <BaseLabelTracker
        interceptBases={interceptBases}
        onLabelsUpdate={onLabelsUpdate}
      />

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
  const [baseLabels, setBaseLabels] = useState<Array<{ name: string; x: number; y: number; z: number }>>([]);

  // Calculate camera position to show the full arc
  // Position camera to show Pacific trajectory centered in viewport
  // Camera looks from the side/above to show the arc clearly
  const minutes = Math.floor(props.tMinusSeconds / 60);
  const seconds = props.tMinusSeconds % 60;
  const formatDigit = (num: number) => num.toString().padStart(2, '0');

  const handleLabelsUpdate = (labels: Array<{ name: string; x: number; y: number; z: number }>) => {
    setBaseLabels(labels);
  };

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
        <GlobeContent {...props} onLabelsUpdate={handleLabelsUpdate} />
      </Canvas>

      {/* Base labels - positioned above GBI bases */}
      {baseLabels.map((label, idx) => (
        label.z < 1 && ( // Only show if not behind camera
          <div
            key={idx}
            className="absolute pointer-events-none z-30"
            style={{
              left: `${label.x}px`,
              top: `${label.y}px`,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <div className="bg-green-400/20 border border-green-400 rounded px-2 py-0.5 backdrop-blur-sm">
              <div className="text-xs font-mono font-bold text-green-400 whitespace-nowrap">
                {label.name}
              </div>
            </div>
          </div>
        )
      ))}

      {/* Timer overlay - right side */}
      {(() => {
        // Find active intercept missiles
        const activeIntercepts = props.missiles?.filter(
          m => m.type === 'intercept' && m.status === 'inFlight'
        ) || [];
        const earliestInterceptTime = activeIntercepts.length > 0
          ? Math.min(...activeIntercepts.map(m => m.timeToImpact))
          : null;
        const interceptMinutes = earliestInterceptTime !== null ? Math.floor(earliestInterceptTime / 60) : 0;
        const interceptSeconds = earliestInterceptTime !== null ? Math.round(earliestInterceptTime % 60) : 0;

        return (
          <div className="absolute top-4 right-4 bg-black/90 rounded px-3 py-2 border border-cyan-900/50 backdrop-blur-sm">
            <div className="text-xs text-cyan-400/80 font-mono mb-1">TIME TO IMPACT</div>
            <div className="text-2xl md:text-3xl font-mono font-bold text-red-500 seven-segment">
              {formatDigit(minutes)}:{formatDigit(seconds)}
            </div>

            {/* Time to Intercept - shown when GBIs are in flight */}
            {earliestInterceptTime !== null && (
              <div className="mt-2 pt-2 border-t border-green-900/50">
                <div className="text-xs text-green-400/70 font-mono mb-1">TIME TO INTERCEPT</div>
                <div className="text-lg font-mono font-bold text-green-400 seven-segment-green">
                  {formatDigit(interceptMinutes)}:{formatDigit(interceptSeconds)}
                </div>
                <div className="text-xs text-green-400/50 font-mono">
                  {activeIntercepts.length} GBI{activeIntercepts.length !== 1 ? 's' : ''} tracking
                </div>
              </div>
            )}
          </div>
        );
      })()}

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

      {/* GBI Bases overlay */}
      {props.interceptBases && props.interceptBases.length > 0 && (
        <div className="absolute bottom-4 left-4 bg-black/90 rounded px-3 py-2 border border-cyan-900/50 backdrop-blur-sm">
          <div className="text-xs text-cyan-400/80 font-mono mb-1">GBI BASES</div>
          <div className="space-y-1">
            {props.interceptBases.map((base) => {
              const zone = props.interceptZones?.find((z) => z.baseId === base.id);
              const statusColor = zone?.canIntercept ? 'text-green-400' : 'text-gray-500';
              return (
                <div key={base.id} className="flex items-center space-x-2">
                  <div className={`w-2 h-2 rounded-full bg-green-400`}></div>
                  <div className={`text-xs font-mono ${statusColor}`}>
                    {base.name.split(',')[0]}: {base.availableInterceptors}/{base.totalInterceptors}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}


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
        .seven-segment-green {
          text-shadow:
            0 0 2px currentColor,
            0 0 4px currentColor,
            0 0 8px rgba(34, 197, 94, 0.5);
          font-feature-settings: 'tnum';
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.15em;
        }
      `}</style>
    </div>
  );
}
