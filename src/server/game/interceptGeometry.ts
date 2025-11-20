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
 * Fort Greely: 40 interceptors, Vandenberg: 4 interceptors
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
  {
    id: 'vandenberg',
    name: 'Vandenberg SFB, California',
    location: { lat: 34.75, lon: -120.5 },
    type: 'GBI',
    totalInterceptors: 4,
    maxRange: 3000, // km
    interceptAltitude: { min: 100, max: 2000 }, // km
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
 * Calculate the current position of a missile along its trajectory
 * Returns estimated lat/lon based on flight time
 */
export function calculateMissilePosition(
  missile: Missile,
  currentTime: number
): { lat: number; lon: number } {
  const flightTime = (currentTime - missile.launchedAt) / 1000; // seconds
  const progress = Math.min(flightTime / missile.totalFlightTime, 1.0);

  // Simple linear interpolation (in reality, ICBMs follow ballistic arcs)
  const lat = missile.origin.lat + (missile.target.lat - missile.origin.lat) * progress;
  const lon = missile.origin.lon + (missile.target.lon - missile.origin.lon) * progress;

  return { lat, lon };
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
