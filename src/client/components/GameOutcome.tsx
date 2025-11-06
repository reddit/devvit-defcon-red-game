import { GameOutcome as GameOutcomeType } from '../../shared/types/api';

interface GameOutcomeProps {
  outcome: GameOutcomeType;
  onRestart: () => void;
}

export function GameOutcome({ outcome, onRestart }: GameOutcomeProps) {
  const getOutcomeColor = () => {
    if (outcome.globalWar) return 'bg-red-900 border-red-600';
    if (outcome.chicagoOutcome === 'safe') return 'bg-green-900 border-green-600';
    return 'bg-orange-900 border-orange-600';
  };

  const getOutcomeTitle = () => {
    if (outcome.globalWar) return 'GLOBAL THERMONUCLEAR WAR';
    if (outcome.chicagoOutcome === 'safe') return 'CRISIS RESOLVED';
    if (outcome.chicagoOutcome === 'partial') return 'CHICAGO SEVERELY DAMAGED';
    return 'NUCLEAR DETONATION';
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div
        className={`max-w-2xl w-full rounded-lg border-2 p-6 md:p-8 ${getOutcomeColor()} animate-fade-in`}
      >
        {/* Title */}
        <h1 className="text-2xl md:text-4xl font-bold text-white text-center mb-6 font-mono">
          {getOutcomeTitle()}
        </h1>

        {/* Summary */}
        <div className="bg-black/40 rounded-lg p-4 mb-6">
          <p className="text-white text-sm md:text-base leading-relaxed">{outcome.summaryText}</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-black/40 rounded-lg p-4">
            <div className="text-slate-400 text-xs uppercase mb-1">Chicago</div>
            <div className="text-white font-mono font-bold">
              {outcome.chicagoOutcome.replace('_', ' ').toUpperCase()}
            </div>
          </div>

          <div className="bg-black/40 rounded-lg p-4">
            <div className="text-slate-400 text-xs uppercase mb-1">Retaliation</div>
            <div className="text-white font-mono font-bold">
              {outcome.retaliationType.toUpperCase()}
            </div>
          </div>

          <div className="bg-black/40 rounded-lg p-4">
            <div className="text-slate-400 text-xs uppercase mb-1">Global War</div>
            <div className="text-white font-mono font-bold">{outcome.globalWar ? 'YES' : 'NO'}</div>
          </div>

          <div className="bg-black/40 rounded-lg p-4">
            <div className="text-slate-400 text-xs uppercase mb-1">In Command</div>
            <div className="text-white font-mono font-bold">
              {outcome.removedFromPower ? 'NO' : 'YES'}
            </div>
          </div>
        </div>

        {/* Actions */}
        <button
          onClick={onRestart}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-lg transition-colors"
        >
          New Scenario
        </button>
      </div>
    </div>
  );
}
