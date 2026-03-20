import { useState, useEffect } from 'react';
import { SessionAnalytics, DailyAnalytics, ChatMessage } from '../../shared/types/game';

interface AdminAnalyticsPanelProps {
  onClose: () => void;
}

type ViewMode = 'overview' | 'session' | 'chat';

interface SessionChatData {
  sessionId: string;
  scenarioName: string;
  messages: ChatMessage[];
  outcome?: {
    chicagoOutcome: string;
    retaliationType: string;
    globalWar: boolean;
  };
}

export function AdminAnalyticsPanel({ onClose }: AdminAnalyticsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('overview');

  // Overview data
  const [dailyData, setDailyData] = useState<DailyAnalytics[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);

  // Session detail data
  const [selectedSession, setSelectedSession] = useState<SessionAnalytics | null>(null);

  // Chat data
  const [chatData, setChatData] = useState<SessionChatData | null>(null);

  // Fetch recent analytics on mount
  useEffect(() => {
    fetchRecentAnalytics();
  }, []);

  const fetchRecentAnalytics = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/analytics/recent');
      if (!response.ok) throw new Error('Failed to fetch analytics');

      const data = await response.json();
      setDailyData(data.daily || []);
      setTotalSessions(data.totalSessions || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const fetchSessionDetails = async (sessionId: string) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/admin/analytics/session/${sessionId}`);
      if (!response.ok) throw new Error('Session not found');

      const data = await response.json();
      setSelectedSession(data);
      setViewMode('session');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const fetchSessionChat = async (sessionId: string) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/admin/analytics/session/${sessionId}/chat`);
      if (!response.ok) throw new Error('Session chat not found');

      const data = await response.json();
      setChatData(data);
      setViewMode('chat');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleString();
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  const renderOverview = () => (
    <div className="space-y-4">
      {/* Summary */}
      <div className="bg-slate-800 rounded-lg p-4">
        <h3 className="text-lg font-bold text-cyan-400 mb-2">Last 7 Days</h3>
        <div className="text-3xl font-bold text-white">{totalSessions}</div>
        <div className="text-sm text-slate-400">Total Sessions</div>
      </div>

      {/* Daily breakdown */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider">Sessions by Day</h3>
        {dailyData.length === 0 ? (
          <div className="text-slate-500 text-sm">No sessions recorded yet</div>
        ) : (
          dailyData.map((day) => (
            <div
              key={day.date}
              className="bg-slate-800 rounded-lg p-3 flex justify-between items-center"
            >
              <div>
                <div className="text-white font-mono">{day.date}</div>
                <div className="text-sm text-slate-400">{day.sessionCount} session{day.sessionCount !== 1 ? 's' : ''}</div>
              </div>
              <div className="flex gap-2">
                {day.sessionIds.slice(0, 3).map((sessionId) => (
                  <button
                    key={sessionId}
                    onClick={() => fetchSessionDetails(sessionId)}
                    className="text-xs bg-cyan-900/50 hover:bg-cyan-800 text-cyan-300 px-2 py-1 rounded font-mono"
                    title={sessionId}
                  >
                    {sessionId.slice(-8)}
                  </button>
                ))}
                {day.sessionIds.length > 3 && (
                  <span className="text-xs text-slate-500">+{day.sessionIds.length - 3} more</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  const renderSessionDetails = () => {
    if (!selectedSession) return null;

    return (
      <div className="space-y-4">
        {/* Back button */}
        <button
          onClick={() => setViewMode('overview')}
          className="text-cyan-400 hover:text-cyan-300 text-sm flex items-center gap-1"
        >
          <span>&larr;</span> Back to Overview
        </button>

        {/* Session header */}
        <div className="bg-slate-800 rounded-lg p-4">
          <h3 className="text-lg font-bold text-cyan-400 mb-2">{selectedSession.scenarioName}</h3>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="text-slate-400">Started:</span>
              <span className="text-white ml-2">{formatDate(selectedSession.startedAt)}</span>
            </div>
            <div>
              <span className="text-slate-400">Duration:</span>
              <span className="text-white ml-2">{formatDuration(selectedSession.durationSeconds)}</span>
            </div>
          </div>
        </div>

        {/* Outcome */}
        {selectedSession.outcome && (
          <div className="bg-slate-800 rounded-lg p-4">
            <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Outcome</h4>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className={`p-2 rounded ${
                selectedSession.outcome.chicagoOutcome === 'safe' ? 'bg-green-900/50 text-green-300' :
                selectedSession.outcome.chicagoOutcome === 'partial' ? 'bg-amber-900/50 text-amber-300' :
                'bg-red-900/50 text-red-300'
              }`}>
                <div className="font-bold">Chicago</div>
                <div className="text-xs">{selectedSession.outcome.chicagoOutcome}</div>
              </div>
              <div className={`p-2 rounded ${
                selectedSession.outcome.retaliationType === 'none' ? 'bg-green-900/50 text-green-300' :
                selectedSession.outcome.retaliationType === 'conventional' ? 'bg-amber-900/50 text-amber-300' :
                'bg-red-900/50 text-red-300'
              }`}>
                <div className="font-bold">Retaliation</div>
                <div className="text-xs">{selectedSession.outcome.retaliationType}</div>
              </div>
              <div className={`p-2 rounded ${
                selectedSession.outcome.globalWar ? 'bg-red-900/50 text-red-300' : 'bg-green-900/50 text-green-300'
              }`}>
                <div className="font-bold">Global War</div>
                <div className="text-xs">{selectedSession.outcome.globalWar ? 'YES' : 'NO'}</div>
              </div>
            </div>
          </div>
        )}

        {/* Key decisions */}
        <div className="bg-slate-800 rounded-lg p-4">
          <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Key Decisions</h4>
          <div className="flex flex-wrap gap-2">
            {selectedSession.authorizedIntercept && (
              <span className="bg-green-900/50 text-green-300 px-2 py-1 rounded text-xs">Intercept</span>
            )}
            {selectedSession.authorizedNuclearStrike && (
              <span className="bg-red-900/50 text-red-300 px-2 py-1 rounded text-xs">Nuclear Strike</span>
            )}
            {selectedSession.authorizedConventionalStrike && (
              <span className="bg-amber-900/50 text-amber-300 px-2 py-1 rounded text-xs">Conventional Strike</span>
            )}
            {selectedSession.openedHotline && (
              <span className="bg-blue-900/50 text-blue-300 px-2 py-1 rounded text-xs">Hotline</span>
            )}
            {selectedSession.evacuatedCity && (
              <span className="bg-purple-900/50 text-purple-300 px-2 py-1 rounded text-xs">Evacuation</span>
            )}
          </div>
        </div>

        {/* Commands */}
        <div className="bg-slate-800 rounded-lg p-4">
          <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">
            Commands ({selectedSession.commands.length})
          </h4>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {selectedSession.commands.map((cmd, i) => (
              <div key={i} className="text-xs font-mono flex justify-between items-center">
                <span className={cmd.success ? 'text-green-300' : 'text-red-300'}>
                  {cmd.command}
                </span>
                <span className="text-slate-500">T-{cmd.tMinus}s</span>
              </div>
            ))}
          </div>
        </div>

        {/* View chat button */}
        <button
          onClick={() => fetchSessionChat(selectedSession.sessionId)}
          className="w-full bg-cyan-900/50 hover:bg-cyan-800 text-cyan-300 py-2 rounded font-mono text-sm"
        >
          View Full Chat ({selectedSession.totalMessages} messages)
        </button>
      </div>
    );
  };

  const renderChat = () => {
    if (!chatData) return null;

    return (
      <div className="space-y-4">
        {/* Back button */}
        <button
          onClick={() => setViewMode('session')}
          className="text-cyan-400 hover:text-cyan-300 text-sm flex items-center gap-1"
        >
          <span>&larr;</span> Back to Session
        </button>

        {/* Chat header */}
        <div className="bg-slate-800 rounded-lg p-3">
          <h3 className="text-lg font-bold text-cyan-400">{chatData.scenarioName}</h3>
          <div className="text-sm text-slate-400">{chatData.messages.length} messages</div>
        </div>

        {/* Messages */}
        <div className="bg-slate-800 rounded-lg p-3 max-h-[50vh] overflow-y-auto space-y-2">
          {chatData.messages.map((msg, i) => (
            <div
              key={i}
              className={`text-xs p-2 rounded ${
                msg.role === 'player' ? 'bg-blue-900/30 border-l-2 border-blue-500' :
                msg.role === 'system' ? 'bg-slate-700/50 border-l-2 border-slate-500' :
                'bg-slate-900/50 border-l-2 border-cyan-500'
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span className={`font-bold ${
                  msg.role === 'player' ? 'text-blue-300' :
                  msg.role === 'system' ? 'text-slate-300' :
                  'text-cyan-300'
                }`}>
                  {msg.role === 'player' ? 'President' :
                   msg.role === 'system' ? 'SYSTEM' :
                   msg.from || 'Advisor'}
                </span>
                <span className="text-slate-500">T-{msg.tMinus}s</span>
              </div>
              <div className="text-slate-200">{msg.content}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-purple-500 rounded-lg max-w-2xl w-full shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="border-b border-purple-500 p-3 flex items-center justify-between flex-shrink-0 bg-purple-950/30">
          <div>
            <h2 className="text-lg font-bold text-purple-400 font-mono">
              ADMIN ANALYTICS
            </h2>
            <p className="text-xs text-purple-600 font-mono mt-0.5">
              Session analytics and chat history
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-purple-400 hover:text-white transition-colors p-1"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto flex-1 min-h-0">
          {loading && (
            <div className="text-center text-slate-400 py-8">
              Loading...
            </div>
          )}

          {error && (
            <div className="bg-red-900/50 border border-red-700 text-red-300 p-3 rounded mb-4">
              {error}
            </div>
          )}

          {!loading && !error && viewMode === 'overview' && renderOverview()}
          {!loading && !error && viewMode === 'session' && renderSessionDetails()}
          {!loading && !error && viewMode === 'chat' && renderChat()}
        </div>
      </div>
    </div>
  );
}
