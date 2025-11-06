interface CountdownTimerProps {
  tMinusSeconds: number;
}

export function CountdownTimer({ tMinusSeconds }: CountdownTimerProps) {
  const minutes = Math.floor(tMinusSeconds / 60);
  const seconds = tMinusSeconds % 60;

  const formatDigit = (num: number) => num.toString().padStart(2, '0');

  return (
    <div className="bg-black/80 rounded px-3 py-2 border border-red-900/50">
      <div className="text-xs text-slate-400 font-mono mb-1">TIME TO IMPACT</div>
      <div className="text-2xl md:text-3xl font-mono font-bold text-red-500 seven-segment">
        {formatDigit(minutes)}:{formatDigit(seconds)}
      </div>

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
      `}</style>
    </div>
  );
}
