import { Missile } from '../../shared/types/game';

interface CountdownTimerProps {
  tMinusSeconds: number;
  missiles?: Missile[];
}

export function CountdownTimer({ tMinusSeconds, missiles }: CountdownTimerProps) {
  const minutes = Math.floor(tMinusSeconds / 60);
  const seconds = tMinusSeconds % 60;

  const formatDigit = (num: number) => num.toString().padStart(2, '0');

  // Find active intercept missiles and get the earliest intercept time
  const activeIntercepts = missiles?.filter(
    m => m.type === 'intercept' && m.status === 'inFlight'
  ) || [];

  const earliestInterceptTime = activeIntercepts.length > 0
    ? Math.min(...activeIntercepts.map(m => m.timeToImpact))
    : null;

  const interceptMinutes = earliestInterceptTime !== null ? Math.floor(earliestInterceptTime / 60) : 0;
  const interceptSeconds = earliestInterceptTime !== null ? earliestInterceptTime % 60 : 0;

  return (
    <div className="bg-black/80 rounded px-3 py-2 border border-red-900/50">
      <div className="text-xs text-slate-400 font-mono mb-1">TIME TO IMPACT</div>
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
            {activeIntercepts.length} GBI{activeIntercepts.length !== 1 ? 's' : ''} in flight
          </div>
        </div>
      )}

      {/* Add CSS for seven-segment display effect */}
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
