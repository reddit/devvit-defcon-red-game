import { useState } from 'react';
import { OrderType } from '../../shared/types/api';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';

interface DebugPanelProps {
  sessionId: string;
  launchCode: string;
  username?: string;
  scenarioId?: string;
  scenarioName?: string;
  isAdmin?: boolean; // Only admins see dev tools
  onClose: () => void;
  onPrepopulateChat?: (text: string) => void;
}

interface CommandDef {
  emoji: string;
  label: string;
  example: string;
  color: 'red' | 'amber' | 'blue' | 'green';
  action: 'prepopulate' | 'execute';
  orderType?: OrderType;
  payload?: Record<string, unknown>;
}

const colorClasses = {
  red: 'bg-red-900/60 hover:bg-red-800/80 border-red-700',
  amber: 'bg-amber-900/60 hover:bg-amber-800/80 border-amber-700',
  blue: 'bg-blue-900/60 hover:bg-blue-800/80 border-blue-700',
  green: 'bg-green-900/60 hover:bg-green-800/80 border-green-700',
};

export function DebugPanel({ sessionId, launchCode, scenarioId, scenarioName, isAdmin, onClose, onPrepopulateChat }: DebugPanelProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string>('');
  const [showAnalytics, setShowAnalytics] = useState(false);

  // Commands that prepopulate the chat (user needs to add parameters)
  const prepopulateCommands: CommandDef[] = [
    { emoji: '🚀', label: 'Nuclear Strike', example: `/nuke ${launchCode} <country>`, color: 'red', action: 'prepopulate' },
    { emoji: '📞', label: 'Hotline', example: '/hotline <country>', color: 'blue', action: 'prepopulate' },
    { emoji: '💣', label: 'Conv. Strike', example: '/strike <target>', color: 'amber', action: 'prepopulate' },
  ];

  // Commands that execute immediately
  const executeCommands: CommandDef[] = [
    { emoji: '🛡️', label: 'Intercept', example: '/intercept', color: 'green', action: 'execute', orderType: 'AUTHORIZE_INTERCEPT', payload: {} },
    { emoji: '⚠️', label: 'DEFCON 1', example: '/defcon 1', color: 'amber', action: 'execute', orderType: 'SET_DEFCON', payload: { command: 'STRATCOM', level: 1 } },
    { emoji: '🎯', label: 'THAAD', example: '/thaad', color: 'amber', action: 'execute', orderType: 'DEPLOY_THAAD', payload: { location: 'Chicago' } },
    { emoji: '🔔', label: 'Warn Public', example: '/alert', color: 'green', action: 'execute', orderType: 'WARN_PUBLIC', payload: {} },
    { emoji: '🚨', label: 'Evacuate', example: '/evacuate', color: 'green', action: 'execute', orderType: 'EVACUATE_CITY', payload: { city: 'Chicago' } },
    { emoji: '🏛️', label: 'Continuity', example: '/cog', color: 'green', action: 'execute', orderType: 'AUTHORIZE_CONTINUITY', payload: {} },
    { emoji: '👔', label: 'Cabinet', example: '/cabinet', color: 'green', action: 'execute', orderType: 'CONSULT_CABINET', payload: {} },
  ];

  const executeOrder = async (orderType: OrderType, payload: Record<string, unknown>) => {
    setLoading(true);
    setResult('');

    try {
      const response = await fetch('/api/game/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          order: {
            orderType,
            payload,
            timestamp: Date.now(),
          },
        }),
      });

      const data = await response.json();
      if (response.ok) {
        setResult(`✅ ${data.message || 'Success'}`);
      } else {
        setResult(`❌ ${data.error || 'Failed'}`);
      }
    } catch (error) {
      setResult(`❌ Error: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  const executeDevCommand = async (endpoint: string, label: string) => {
    setLoading(true);
    setResult('');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });

      const data = await response.json();
      if (response.ok) {
        setResult(`✅ ${label} - ${data.message || 'Success'}`);
      } else {
        setResult(`❌ ${data.error || 'Failed'}`);
      }
    } catch (error) {
      setResult(`❌ Error: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  const handlePrepopulate = (example: string) => {
    if (onPrepopulateChat) {
      // Extract just the command part (without the parameter placeholder)
      const cmdPart = example.split(' <')[0];
      onPrepopulateChat(cmdPart + ' ');
    }
  };

  const handleExecute = (cmd: CommandDef) => {
    if (cmd.orderType && cmd.payload !== undefined) {
      executeOrder(cmd.orderType, cmd.payload);
    }
  };

  const CommandButton = ({ cmd }: { cmd: CommandDef }) => (
    <button
      onClick={() => cmd.action === 'prepopulate' ? handlePrepopulate(cmd.example) : handleExecute(cmd)}
      disabled={loading}
      className={`flex flex-col items-center p-3 rounded-lg border transition-all disabled:opacity-50 ${colorClasses[cmd.color]}`}
    >
      <span className="text-2xl mb-1">{cmd.emoji}</span>
      <span className="text-sm font-semibold text-white">{cmd.label}</span>
      <span className="text-xs text-slate-400 font-mono mt-1">{cmd.example}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-cyan-500 rounded-lg max-w-lg w-full shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="border-b border-cyan-500 p-3 flex items-center justify-between flex-shrink-0 bg-cyan-950/30">
          <div>
            <h2 className="text-lg font-bold text-cyan-400 font-mono">
              COMMANDS
            </h2>
            <p className="text-xs text-cyan-600 font-mono mt-0.5">
              Tap to fill chat or execute
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-cyan-400 hover:text-white transition-colors p-1"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* Result display */}
          {result && (
            <div className="bg-slate-800 border border-cyan-700 rounded p-2 text-sm font-mono text-cyan-300">
              {result}
            </div>
          )}

          {/* Commands that need parameters - prepopulate chat */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Fill Chat</h3>
            <div className="grid grid-cols-3 gap-2">
              {prepopulateCommands.map((cmd) => (
                <CommandButton key={cmd.label} cmd={cmd} />
              ))}
            </div>
          </div>

          {/* Commands that execute immediately */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Quick Execute</h3>
            <div className="grid grid-cols-3 gap-2">
              {executeCommands.map((cmd) => (
                <CommandButton key={cmd.label} cmd={cmd} />
              ))}
            </div>
          </div>

          {/* Dev Tools - Admin Only */}
          {isAdmin && (
            <div className="space-y-2 border-t-2 border-purple-500 pt-3">
              <h3 className="text-xs font-bold text-purple-400 uppercase tracking-wider">
                Dev Tools
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-to-gbi-entry', 'GBI Entry')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  🛡️ 2s Before GBI Entry
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-to-gbi-exit', 'GBI Exit')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  🛡️ 2s Before GBI Exit
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-time', 'Skip 5min')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  ⏩ Skip 5 Minutes
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-to-terminal', 'Terminal')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  ⏱️ Terminal Mode
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-intercept-success', 'Success')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  ✅ Intercept Success
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-impact', 'Impact')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  💥 Trigger Impact
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-endgame', 'Endgame')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  🎬 Trigger Endgame
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-false-alarm', 'False Alarm')}
                  disabled={loading}
                  className="bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-2 py-2 rounded text-xs font-mono"
                >
                  🚨 False Alarm
                </button>
              </div>

              {/* Admin Analytics Button */}
              <button
                onClick={() => setShowAnalytics(true)}
                className="w-full bg-purple-900/50 hover:bg-purple-800/70 border border-purple-700 text-white px-3 py-2 rounded text-sm font-mono mt-2"
              >
                📊 Admin Analytics
              </button>
            </div>
          )}

          {/* Info */}
          <div className="text-xs text-slate-500 font-mono pt-2 border-t border-slate-700 space-y-1">
            <div>Launch Code: <span className="text-amber-400 select-all">{launchCode}</span></div>
            {scenarioId && (
              <div>Scenario: <span className="text-cyan-400">{scenarioName || scenarioId}</span></div>
            )}
            {scenarioId && (
              <div className="text-slate-600">ID: {scenarioId}</div>
            )}
          </div>
        </div>
      </div>

      {/* Admin Analytics Panel */}
      {showAnalytics && (
        <AdminAnalyticsPanel onClose={() => setShowAnalytics(false)} />
      )}
    </div>
  );
}
