import { GameState, Order } from '../../shared/types/api';

interface ActionPanelProps {
  gameState: GameState;
  onSubmitOrder: (order: Order) => void;
  disabled?: boolean;
}

export function ActionPanel({ gameState, onSubmitOrder, disabled }: ActionPanelProps) {
  const handleDefcon1 = () => {
    onSubmitOrder({
      orderType: 'SET_DEFCON',
      payload: { command: 'STRATCOM', level: 1 },
      timestamp: Date.now(),
    });
  };

  const handleIntercept = () => {
    onSubmitOrder({
      orderType: 'AUTHORIZE_INTERCEPT',
      payload: {},
      timestamp: Date.now(),
    });
  };

  const handleWarnPublic = () => {
    onSubmitOrder({
      orderType: 'WARN_PUBLIC',
      payload: {},
      timestamp: Date.now(),
    });
  };

  const handleHotline = (nation: string) => {
    onSubmitOrder({
      orderType: 'OPEN_HOTLINE',
      payload: { nation },
      timestamp: Date.now(),
    });
  };

  const isInterceptAvailable =
    gameState.threatTracks[0]?.interceptStatus === 'none' && gameState.clock.phase === 'preImpact';
  const isPublicAlertAvailable = !gameState.domestic.publicAlerted;
  const isRussiaHotlineAvailable = gameState.foreignPosture.Russia.hotlineStatus === 'available';
  const isChinaHotlineAvailable = gameState.foreignPosture.China.hotlineStatus === 'available';
  const isDefcon1Available = gameState.usPosture.defcon.STRATCOM > 1;

  return (
    <div className="bg-slate-900 border-t border-slate-700 p-4">
      <div className="text-xs text-slate-400 uppercase tracking-wider mb-3 font-mono">
        Presidential Actions
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
        {/* DEFCON 1 */}
        <button
          onClick={handleDefcon1}
          disabled={disabled || !isDefcon1Available}
          className="bg-red-600 hover:bg-red-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-4 py-3 rounded-lg font-medium text-sm transition-colors disabled:cursor-not-allowed"
        >
          DEFCON 1
        </button>

        {/* Authorize Intercept */}
        <button
          onClick={handleIntercept}
          disabled={disabled || !isInterceptAvailable}
          className="bg-yellow-600 hover:bg-yellow-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-4 py-3 rounded-lg font-medium text-sm transition-colors disabled:cursor-not-allowed"
        >
          Intercept
        </button>

        {/* Warn Public */}
        <button
          onClick={handleWarnPublic}
          disabled={disabled || !isPublicAlertAvailable}
          className="bg-orange-600 hover:bg-orange-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-4 py-3 rounded-lg font-medium text-sm transition-colors disabled:cursor-not-allowed"
        >
          Warn Public
        </button>

        {/* Russia Hotline */}
        <button
          onClick={() => handleHotline('Russia')}
          disabled={disabled || !isRussiaHotlineAvailable}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-4 py-3 rounded-lg font-medium text-sm transition-colors disabled:cursor-not-allowed"
        >
          Call Russia
        </button>

        {/* China Hotline */}
        <button
          onClick={() => handleHotline('China')}
          disabled={disabled || !isChinaHotlineAvailable}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-4 py-3 rounded-lg font-medium text-sm transition-colors disabled:cursor-not-allowed"
        >
          Call China
        </button>
      </div>

      {/* Status indicators */}
      <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <div className="bg-slate-800 px-3 py-2 rounded">
          <div className="text-slate-400">DEFCON</div>
          <div className="text-red-400 font-mono font-bold">
            {gameState.usPosture.defcon.STRATCOM}
          </div>
        </div>
        <div className="bg-slate-800 px-3 py-2 rounded">
          <div className="text-slate-400">Public Alert</div>
          <div className={`font-mono font-bold ${gameState.domestic.publicAlerted ? 'text-orange-400' : 'text-slate-500'}`}>
            {gameState.domestic.publicAlerted ? 'ACTIVE' : 'OFF'}
          </div>
        </div>
        <div className="bg-slate-800 px-3 py-2 rounded">
          <div className="text-slate-400">Panic Level</div>
          <div className="text-yellow-400 font-mono font-bold">
            {Math.round(gameState.domestic.panicLevel * 100)}%
          </div>
        </div>
        <div className="bg-slate-800 px-3 py-2 rounded">
          <div className="text-slate-400">Phase</div>
          <div className="text-blue-400 font-mono font-bold uppercase">
            {gameState.clock.phase}
          </div>
        </div>
      </div>
    </div>
  );
}
