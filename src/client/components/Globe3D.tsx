import { useRef, useMemo } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { OrbitControls, Sphere, Line } from '@react-three/drei';
import * as THREE from 'three';
import { ThreatTrack } from '../../shared/types/api';

interface Globe3DProps {
  threatTrack: ThreatTrack;
  tMinusSeconds: number;
  initialTimeSeconds: number;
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

function GlobeContent({ threatTrack, tMinusSeconds, initialTimeSeconds }: Globe3DProps) {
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

      {/* Trajectory arc - brighter and more visible */}
      <Line
        points={arcPoints}
        color="#ff0000"
        lineWidth={2.5}
      />

      {/* Origin marker - larger and more visible */}
      <group position={originPos}>
        <Sphere args={[0.08, 16, 16]}>
          <meshBasicMaterial color="#ffaa00" />
        </Sphere>
        {/* Pulsing ring around origin */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.12, 0.15, 32]} />
          <meshBasicMaterial color="#ffaa00" transparent opacity={0.4} />
        </mesh>
      </group>

      {/* Target marker - larger and more visible */}
      <group position={targetPos}>
        <Sphere args={[0.08, 16, 16]}>
          <meshBasicMaterial color="#ff0000" />
        </Sphere>
        {/* Pulsing ring around target */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.12, 0.15, 32]} />
          <meshBasicMaterial color="#ff0000" transparent opacity={0.4} />
        </mesh>
      </group>

      {/* Missile position */}
      {progress > 0 && progress < 1 && threatTrack.interceptStatus !== 'success' && (
        <Sphere args={[0.06, 16, 16]} position={currentPos}>
          <meshBasicMaterial color="#ffff00" />
        </Sphere>
      )}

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
