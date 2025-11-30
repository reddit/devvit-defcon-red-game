/**
 * Intercept Geometry Calculations
 *
 * Handles realistic calculations for GBI and THAAD intercept zones,
 * including great circle distance, missile trajectory analysis,
 * and intercept window determination.
 */

import { InterceptBase, InterceptZone, Missile, ThreatTrack } from '../../shared/types/game';

/**
 * GBI Base Definitions
 * Fort Greely: 40 interceptors
 */
export const GBI_BASES: Omit<InterceptBase, 'availableInterceptors'>[] = [
  {
    id: 'fort_greely',
    name: 'Fort Greely, Alaska',
    location: { lat: 64.0, lon: -145.7 },
    type: 'GBI',
    totalInterceptors: 40,
    maxRange: 3000, // km - realistic midcourse intercept range
    interceptAltitude: { min: 100, max: 2000 }, // km - exo-atmospheric
  },
];

/**
 * Calculate great circle distance between two lat/lon points
 * Returns distance in kilometers
 */
export function calculateGreatCircleDistance(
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

/**
 * Convert lat/lon to 3D cartesian coordinates on a unit sphere
 */
function latLonToCartesian(lat: number, lon: number): { x: number; y: number; z: number } {
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;

  return {
    x: Math.cos(latRad) * Math.cos(lonRad),
    y: Math.sin(latRad),
    z: Math.cos(latRad) * Math.sin(lonRad),
  };
}

/**
 * Convert 3D cartesian coordinates back to lat/lon
 */
function cartesianToLatLon(x: number, y: number, z: number): { lat: number; lon: number } {
  const lat = Math.asin(y) * (180 / Math.PI);
  const lon = Math.atan2(z, x) * (180 / Math.PI);
  return { lat, lon };
}

/**
 * Spherical linear interpolation (SLERP) between two points on a sphere
 * This follows the great circle path, matching the visual trajectory
 */
function slerp(
  start: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
  t: number
): { x: number; y: number; z: number } {
  // Calculate the angle between the two points
  const dot = start.x * end.x + start.y * end.y + start.z * end.z;
  const theta = Math.acos(Math.max(-1, Math.min(1, dot)));

  // Handle edge case where points are very close or identical
  if (theta < 0.0001) {
    return {
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
      z: start.z + (end.z - start.z) * t,
    };
  }

  const sinTheta = Math.sin(theta);
  const a = Math.sin((1 - t) * theta) / sinTheta;
  const b = Math.sin(t * theta) / sinTheta;

  return {
    x: a * start.x + b * end.x,
    y: a * start.y + b * end.y,
    z: a * start.z + b * end.z,
  };
}

/**
 * Calculate the current position of a missile along its great circle trajectory
 * Returns estimated lat/lon based on flight time
 * Uses spherical interpolation to match the visual arc on the globe
 */
export function calculateMissilePosition(
  missile: Missile,
  currentTime: number
): { lat: number; lon: number } {
  const flightTime = (currentTime - missile.launchedAt) / 1000; // seconds
  const progress = Math.min(flightTime / missile.totalFlightTime, 1.0);

  // Convert origin and target to 3D cartesian coordinates
  const originCart = latLonToCartesian(missile.origin.lat, missile.origin.lon);
  const targetCart = latLonToCartesian(missile.target.lat, missile.target.lon);

  // Interpolate along the great circle path using SLERP
  const currentCart = slerp(originCart, targetCart, progress);

  // Convert back to lat/lon
  return cartesianToLatLon(currentCart.x, currentCart.y, currentCart.z);
}

/**
 * Determine if a missile is in the midcourse (interception) phase
 * Midcourse starts after boost phase (~3-4 min) and ends before terminal phase
 *
 * For GBI intercepts:
 * - Boost phase: ~3-5 minutes (first 5% of a 20-min flight)
 * - Midcourse phase: 5%-90% of flight time (GBI intercept window)
 * - Terminal phase: Last 10% (too late for GBI, THAAD only)
 */
export function isInMidcoursePhase(missile: Missile, currentTime: number): boolean {
  const flightTime = (currentTime - missile.launchedAt) / 1000;
  const progress = flightTime / missile.totalFlightTime;

  // Midcourse phase: after boost (5%) and before terminal (90%)
  // For a 20-minute flight: T-19:00 to T-2:00
  // For a 10-minute flight: T-9:30 to T-1:00
  return progress >= 0.05 && progress <= 0.9;
}

/**
 * Calculate intercept zones for all bases given the current threat
 * Returns zones showing which bases can intercept and their effective range
 */
export function calculateInterceptZones(
  bases: InterceptBase[],
  threatMissile: Missile | null,
  currentTime: number
): InterceptZone[] {
  if (!threatMissile) {
    // No threat - show all bases as inactive
    return bases.map((base) => ({
      baseId: base.id,
      center: base.location,
      radius: base.maxRange,
      isActive: false,
      canIntercept: false,
    }));
  }

  const missilePos = calculateMissilePosition(threatMissile, currentTime);
  const inMidcourse = isInMidcoursePhase(threatMissile, currentTime);

  return bases.map((base) => {
    const distanceToMissile = calculateGreatCircleDistance(base.location, missilePos);
    const withinRange = distanceToMissile <= base.maxRange;
    const hasInterceptors = base.availableInterceptors > 0;

    // Can intercept if:
    // 1. Missile is in midcourse phase
    // 2. Missile is within range of this base
    // 3. Base has available interceptors
    const canIntercept = inMidcourse && withinRange && hasInterceptors;

    // Zone is active if missile hasn't passed it yet (missile is in front of or within the zone)
    // Simplified: if in midcourse, zone is active
    const isActive = inMidcourse;

    return {
      baseId: base.id,
      center: base.location,
      radius: base.maxRange,
      isActive,
      canIntercept,
    };
  });
}

/**
 * Find the best base to launch interceptors from
 * Prioritizes bases with:
 * 1. Ability to intercept (in range, in phase)
 * 2. More available interceptors
 * 3. Closer to the threat
 */
export function selectBestInterceptBase(
  bases: InterceptBase[],
  zones: InterceptZone[],
  threatMissile: Missile | null,
  currentTime: number
): InterceptBase | null {
  if (!threatMissile) return null;

  const missilePos = calculateMissilePosition(threatMissile, currentTime);

  // Filter to bases that can intercept
  const capableBases = bases
    .map((base, index) => ({
      base,
      zone: zones[index],
      distance: calculateGreatCircleDistance(base.location, missilePos),
    }))
    .filter((item) => item.zone.canIntercept)
    .sort((a, b) => {
      // Prioritize by available interceptors first
      if (a.base.availableInterceptors !== b.base.availableInterceptors) {
        return b.base.availableInterceptors - a.base.availableInterceptors;
      }
      // Then by distance (closer is better)
      return a.distance - b.distance;
    });

  return capableBases.length > 0 ? capableBases[0].base : null;
}

/**
 * Calculate time to intercept for a GBI launch
 * GBI accelerates to ~8 km/s and travels to intercept point
 */
export function calculateInterceptTime(
  baseLocation: { lat: number; lon: number },
  interceptPoint: { lat: number; lon: number }
): number {
  const distance = calculateGreatCircleDistance(baseLocation, interceptPoint);
  const gbiSpeed = 8; // km/s average speed
  return distance / gbiSpeed; // seconds
}

/**
 * Calculate the intercept point where GBI and threat missile will meet
 * This solves the pursuit problem: find a point where both arrive at the same time
 *
 * Returns the intercept point (lat/lon) and time to intercept (seconds)
 */
export function calculateInterceptRendezvous(
  baseLocation: { lat: number; lon: number },
  threatMissile: Missile,
  currentTime: number
): { interceptPoint: { lat: number; lon: number }; timeToIntercept: number } | null {
  const GBI_SPEED = 8; // km/s

  // Get threat's current progress
  const threatFlightTime = (currentTime - threatMissile.launchedAt) / 1000;
  const threatCurrentProgress = Math.min(threatFlightTime / threatMissile.totalFlightTime, 1.0);

  // We need to find a future time T where:
  // - Threat will be at position P at time T
  // - GBI can reach position P in (T - now) seconds

  // Iterate to find the intercept point
  // Start by guessing the threat will be intercepted at various future times
  const maxIterations = 20;
  const maxFutureSeconds = threatMissile.timeToImpact; // Can't intercept after impact

  let bestInterceptTime: number | null = null;
  let bestInterceptPoint: { lat: number; lon: number } | null = null;
  let smallestError = Infinity;

  // Binary search for the intercept time
  let lowTime = 5; // At least 5 seconds in the future
  let highTime = Math.min(maxFutureSeconds - 10, 300); // At most 5 minutes or before impact

  if (highTime <= lowTime) {
    // Not enough time to intercept
    return null;
  }

  for (let i = 0; i < maxIterations; i++) {
    const testTime = (lowTime + highTime) / 2;

    // Calculate where threat will be at testTime seconds from now
    const futureProgress = Math.min(
      (threatFlightTime + testTime) / threatMissile.totalFlightTime,
      1.0
    );

    // Check if still in midcourse phase (5% to 90%)
    if (futureProgress < 0.05 || futureProgress > 0.90) {
      // Outside intercept window, adjust
      if (futureProgress < 0.05) {
        lowTime = testTime;
      } else {
        highTime = testTime;
      }
      continue;
    }

    // Get threat position at that future time
    const futureTime = currentTime + (testTime * 1000);
    const threatFuturePos = calculateMissilePosition(threatMissile, futureTime);

    // Calculate how long GBI takes to reach that position
    const gbiDistance = calculateGreatCircleDistance(baseLocation, threatFuturePos);
    const gbiFlightTime = gbiDistance / GBI_SPEED;

    // The error is the difference between when GBI arrives and when we predicted
    const error = Math.abs(gbiFlightTime - testTime);

    if (error < smallestError) {
      smallestError = error;
      bestInterceptTime = gbiFlightTime;
      bestInterceptPoint = threatFuturePos;
    }

    // Adjust search range
    if (gbiFlightTime > testTime) {
      // GBI takes longer than predicted, need more time
      lowTime = testTime;
    } else {
      // GBI arrives before predicted, need less time
      highTime = testTime;
    }

    // Good enough convergence (within 1 second)
    if (error < 1) {
      break;
    }
  }

  if (bestInterceptPoint && bestInterceptTime) {
    return {
      interceptPoint: bestInterceptPoint,
      timeToIntercept: Math.round(bestInterceptTime),
    };
  }

  return null;
}
