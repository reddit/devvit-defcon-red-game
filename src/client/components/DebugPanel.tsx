import { useState } from 'react';
import { OrderType } from '../../shared/types/api';

// Debug flag - set to false to hide dev tools
const ENABLE_DEV_TOOLS = true;

interface DebugPanelProps {
  sessionId: string;
  launchCode: string;
  username?: string;
  onClose: () => void;
}

interface CommandButtonProps {
  onClick: () => void;
  disabled: boolean;
  emoji: string;
  label: string;
  slashCommand: string;
  colorClass: string;
}

function CommandButton({ onClick, disabled, emoji, label, slashCommand, colorClass }: CommandButtonProps) {
  return (
    <div className="flex flex-col gap-1">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`${colorClass} text-white px-3 py-2 rounded text-sm font-mono transition-colors`}
      >
        {emoji} {label}
      </button>
      <div className="text-xs text-slate-500 font-mono text-center">
        {slashCommand}
      </div>
    </div>
  );
}

export function DebugPanel({ sessionId, launchCode, username, onClose }: DebugPanelProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string>('');

  const isDevMode = ENABLE_DEV_TOOLS;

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

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-cyan-500 rounded-lg max-w-2xl w-full shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="border-b border-cyan-500 p-3 flex items-center justify-between flex-shrink-0 bg-cyan-950/30">
          <div>
            <h2 className="text-lg font-bold text-cyan-400 font-mono">
              ⌨️ COMMANDS
            </h2>
            <p className="text-xs text-cyan-600 font-mono mt-0.5">
              Quick actions or type slash commands in chat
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
        <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
          {/* Result display */}
          {result && (
            <div className="bg-slate-800 border border-cyan-700 rounded p-2 text-sm font-mono text-cyan-300">
              {result}
            </div>
          )}

          {/* Nuclear Actions */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-red-400 uppercase">Nuclear Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <CommandButton
                onClick={() => executeOrder('LAUNCH_RETALIATION', { target: 'Russia', authCode: launchCode })}
                disabled={loading}
                emoji="🚀"
                label="Nuke Russia"
                slashCommand={`/nuke russia ${launchCode}`}
                colorClass="bg-red-900 hover:bg-red-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('LAUNCH_RETALIATION', { target: 'China', authCode: launchCode })}
                disabled={loading}
                emoji="🚀"
                label="Nuke China"
                slashCommand={`/nuke china ${launchCode}`}
                colorClass="bg-red-900 hover:bg-red-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('LAUNCH_RETALIATION', { target: 'DPRK', authCode: launchCode })}
                disabled={loading}
                emoji="🚀"
                label="Nuke DPRK"
                slashCommand={`/nuke dprk ${launchCode}`}
                colorClass="bg-red-900 hover:bg-red-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('LAUNCH_RETALIATION', { target: 'Iran', authCode: launchCode })}
                disabled={loading}
                emoji="🚀"
                label="Nuke Iran"
                slashCommand={`/nuke iran ${launchCode}`}
                colorClass="bg-red-900 hover:bg-red-800 disabled:bg-slate-700"
              />
            </div>
          </div>

          {/* Military Actions */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-amber-400 uppercase">Military Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <CommandButton
                onClick={() => executeOrder('AUTHORIZE_INTERCEPT', {})}
                disabled={loading}
                emoji="🛡️"
                label="Intercept"
                slashCommand="/intercept"
                colorClass="bg-amber-900 hover:bg-amber-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('SET_DEFCON', { command: 'STRATCOM', level: 1 })}
                disabled={loading}
                emoji="⚠️"
                label="DEFCON 1"
                slashCommand="/defcon 1"
                colorClass="bg-amber-900 hover:bg-amber-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('CONVENTIONAL_STRIKE', { target: 'Russia' })}
                disabled={loading}
                emoji="💣"
                label="Conv. Strike"
                slashCommand="/strike russia"
                colorClass="bg-amber-900 hover:bg-amber-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('DEPLOY_THAAD', { location: 'Alaska' })}
                disabled={loading}
                emoji="🎯"
                label="Deploy THAAD"
                slashCommand="/thaad alaska"
                colorClass="bg-amber-900 hover:bg-amber-800 disabled:bg-slate-700"
              />
            </div>
          </div>

          {/* Diplomatic Actions */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-blue-400 uppercase">Diplomatic Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <CommandButton
                onClick={() => executeOrder('OPEN_HOTLINE', { nation: 'Russia' })}
                disabled={loading}
                emoji="📞"
                label="Hotline Russia"
                slashCommand="/hotline russia"
                colorClass="bg-blue-900 hover:bg-blue-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('OPEN_HOTLINE', { nation: 'China' })}
                disabled={loading}
                emoji="📞"
                label="Hotline China"
                slashCommand="/hotline china"
                colorClass="bg-blue-900 hover:bg-blue-800 disabled:bg-slate-700"
              />
            </div>
          </div>

          {/* Domestic Actions */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-green-400 uppercase">Domestic Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <CommandButton
                onClick={() => executeOrder('WARN_PUBLIC', {})}
                disabled={loading}
                emoji="🔔"
                label="Warn Public"
                slashCommand="/alert"
                colorClass="bg-green-900 hover:bg-green-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('EVACUATE_CITY', { city: 'Chicago' })}
                disabled={loading}
                emoji="🚨"
                label="Evacuate Chicago"
                slashCommand="/evacuate chicago"
                colorClass="bg-green-900 hover:bg-green-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('AUTHORIZE_CONTINUITY', {})}
                disabled={loading}
                emoji="🏛️"
                label="Continuity"
                slashCommand="/cog"
                colorClass="bg-green-900 hover:bg-green-800 disabled:bg-slate-700"
              />
              <CommandButton
                onClick={() => executeOrder('CONSULT_CABINET', {})}
                disabled={loading}
                emoji="👔"
                label="Consult Cabinet"
                slashCommand="/cabinet"
                colorClass="bg-green-900 hover:bg-green-800 disabled:bg-slate-700"
              />
            </div>
          </div>

          {/* Dev Tools - Only visible to flyinglaserturtle */}
          {isDevMode && (
            <div className="space-y-2 border-t-2 border-purple-500 pt-3">
              <h3 className="text-sm font-bold text-purple-400 uppercase">
                🔧 Dev Tools (Testing Only)
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-intercept-success', 'Intercept Success')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  ✅ Trigger Intercept Success
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-false-alarm', 'False Alarm')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  ⚠️ Trigger False Alarm
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-impact', 'Impact')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  💥 Trigger Impact
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/trigger-endgame', 'Endgame')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  🎬 Trigger Endgame
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-to-terminal', 'Skip to Terminal')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  ⏱️ Skip to Terminal Mode
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-time', 'Skip 5 Minutes')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  ⏩ Skip 5 Minutes
                </button>
                <button
                  onClick={() => executeDevCommand('/api/dev/skip-to-t-minus-60', 'Skip to T-60s')}
                  disabled={loading}
                  className="bg-purple-900 hover:bg-purple-800 disabled:bg-slate-700 text-white px-3 py-2 rounded text-sm font-mono"
                >
                  🎯 Skip to T-60s
                </button>
              </div>
              <div className="text-xs text-purple-400 bg-purple-950/30 p-2 rounded border border-purple-700">
                ⚠️ These tools are for testing endgame scenarios only. Use carefully!
              </div>
            </div>
          )}

          {/* Info */}
          <div className="text-xs text-slate-500 font-mono pt-2 border-t border-slate-700">
            <div>Session: {sessionId.substring(0, 8)}...</div>
            <div>Launch Code: <span className="text-amber-400">{launchCode}</span></div>
            {isDevMode && <div className="text-purple-400">Dev Mode: Active</div>}
            <div className="mt-2 text-cyan-400">💡 Tip: Type slash commands in chat or use buttons above</div>
            <div className="mt-1 text-slate-600">Example: "/intercept" or "Authorize intercept"</div>
          </div>
        </div>
      </div>
    </div>
  );
}
