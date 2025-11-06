interface CountdownTimerProps {
  tMinusSeconds: number;
}

export function CountdownTimer({ tMinusSeconds }: CountdownTimerProps) {
  const minutes = Math.floor(tMinusSeconds / 60);
  const seconds = tMinusSeconds % 60;

  const formatDigit = (num: number) => num.toString().padStart(2, '0');

  return (
    <div className="flex flex-col items-center gap-0.5 md:gap-2 p-2 md:p-6 bg-black/90 rounded border md:border-2 border-red-600">
      <div className="hidden md:block text-red-500 text-xs font-mono uppercase tracking-wider">
        Time to Impact
      </div>
      <div className="flex items-center gap-0.5 md:gap-1 font-mono text-2xl md:text-6xl lg:text-7xl text-red-500 tracking-wider">
        <span className="digital-display">{formatDigit(minutes)}</span>
        <span className="animate-pulse">:</span>
        <span className="digital-display">{formatDigit(seconds)}</span>
      </div>
      <div className="text-red-500/70 text-[10px] md:text-xs font-mono">T-MINUS</div>
    </div>
  );
}
