import { useState } from 'react';
import { GameOutcome as GameOutcomeType } from '../../shared/types/api';

interface GameOutcomeProps {
  outcome: GameOutcomeType;
  onRestart: () => void;
  onShare?: (comment: string) => void;
}

export function GameOutcome({ outcome, onRestart, onShare }: GameOutcomeProps) {
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareComment, setShareComment] = useState('');
  const [isSharing, setIsSharing] = useState(false);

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

  const generateShorthandSummary = () => {
    // Format: <leadership moniker> | <Chicago status> | <Retaliation status> | <Global war status> | <command status>
    const leadershipStyle = outcome.playerStats?.leadershipStyle || 'Unknown Leader';

    const chicagoStatus =
      outcome.chicagoOutcome === 'safe' ? 'Saved Chicago' :
      outcome.chicagoOutcome === 'partial' ? 'Chicago Damaged' :
      outcome.chicagoOutcome === 'nuclear_detonation' ? 'Chicago Destroyed' :
      'Chicago Unknown';

    const retaliationStatus =
      outcome.retaliationType === 'none' ? 'No Retaliation' :
      outcome.retaliationType === 'nuclear' ? 'Nuclear Retaliation' :
      outcome.retaliationType === 'conventional' ? 'Conventional Retaliation' :
      'Retaliation Unknown';

    const globalWarStatus = outcome.globalWar ? 'Global War' : 'No Global War';

    const commandStatus = outcome.removedFromPower ? 'Removed from Command' : 'Remained in Command';

    return `${leadershipStyle} | ${chicagoStatus} | ${retaliationStatus} | ${globalWarStatus} | ${commandStatus}`;
  };

  const handleShare = async () => {
    if (!onShare) return;

    setIsSharing(true);
    const fullComment = shareComment.trim()
      ? `${shareComment}\n\n---\n${generateShorthandSummary()}`
      : generateShorthandSummary();

    await onShare(fullComment);
    setIsSharing(false);
    setShowShareModal(false);
    setShareComment('');
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div
        className={`max-w-2xl w-full rounded-lg border-2 p-4 md:p-6 my-4 ${getOutcomeColor()} animate-fade-in max-h-[95vh] overflow-y-auto`}
      >
        {/* Title */}
        <h1 className="text-xl md:text-3xl font-bold text-white text-center mb-4 font-mono">
          {getOutcomeTitle()}
        </h1>

        {/* Summary */}
        <div className="bg-black/40 rounded-lg p-3 mb-4">
          <p className="text-white text-xs md:text-sm leading-relaxed">{outcome.summaryText}</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-2 md:gap-3 mb-4">
          <div className="bg-black/40 rounded-lg p-2 md:p-3">
            <div className="text-slate-400 text-xs uppercase mb-1">Chicago</div>
            <div className="text-white font-mono font-bold text-sm md:text-base">
              {outcome.chicagoOutcome.replace('_', ' ').toUpperCase()}
            </div>
          </div>

          <div className="bg-black/40 rounded-lg p-2 md:p-3">
            <div className="text-slate-400 text-xs uppercase mb-1">Retaliation</div>
            <div className="text-white font-mono font-bold text-sm md:text-base">
              {outcome.retaliationType.toUpperCase()}
            </div>
          </div>

          <div className="bg-black/40 rounded-lg p-2 md:p-3">
            <div className="text-slate-400 text-xs uppercase mb-1">Global War</div>
            <div className="text-white font-mono font-bold text-sm md:text-base">{outcome.globalWar ? 'YES' : 'NO'}</div>
          </div>

          <div className="bg-black/40 rounded-lg p-2 md:p-3">
            <div className="text-slate-400 text-xs uppercase mb-1">In Command</div>
            <div className="text-white font-mono font-bold text-sm md:text-base">
              {outcome.removedFromPower ? 'NO' : 'YES'}
            </div>
          </div>
        </div>

        {/* Player Performance Stats */}
        {outcome.playerStats && (
          <div className="mb-4 space-y-3">
            <h2 className="text-lg md:text-xl font-bold text-white mb-2">YOUR PERFORMANCE</h2>

            {/* Leadership Style Moniker */}
            {outcome.playerStats.leadershipStyle && (
              <div className="bg-gradient-to-r from-amber-900/40 to-orange-900/40 border border-amber-600/50 rounded-lg p-3 text-center">
                <div className="text-amber-400 text-xs uppercase mb-1 font-bold">Leadership Style</div>
                <div className="text-lg md:text-xl font-bold text-amber-200 italic">
                  "{outcome.playerStats.leadershipStyle}"
                </div>
              </div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-black/40 rounded-lg p-2">
                <div className="text-slate-400 text-xs uppercase mb-1">Commands</div>
                <div className="text-white font-mono font-bold text-base md:text-lg">
                  {outcome.playerStats.commandCount}
                </div>
              </div>

              <div className="bg-black/40 rounded-lg p-2">
                <div className="text-slate-400 text-xs uppercase mb-1">Questions</div>
                <div className="text-white font-mono font-bold text-base md:text-lg">
                  {outcome.playerStats.questionCount}
                </div>
              </div>

              {(outcome.playerStats.broCount > 0 || outcome.playerStats.yoCount > 0) && (
                <>
                  <div className="bg-black/40 rounded-lg p-2">
                    <div className="text-slate-400 text-xs uppercase mb-1">Said "bro"</div>
                    <div className="text-amber-400 font-mono font-bold text-base md:text-lg">
                      {outcome.playerStats.broCount}
                    </div>
                  </div>

                  <div className="bg-black/40 rounded-lg p-2">
                    <div className="text-slate-400 text-xs uppercase mb-1">Said "yo"</div>
                    <div className="text-amber-400 font-mono font-bold text-base md:text-lg">
                      {outcome.playerStats.yoCount}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* AI Assessment */}
            {outcome.playerStats.aiAssessment && (
              <div className="bg-red-950/40 border border-red-900/50 rounded-lg p-3">
                <div className="text-red-400 text-xs uppercase mb-1 font-bold">Assessment</div>
                <p className="text-white text-xs md:text-sm leading-relaxed italic">
                  "{outcome.playerStats.aiAssessment}"
                </p>
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={onRestart}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold py-3 rounded-lg transition-colors text-sm md:text-base"
          >
            Close
          </button>
          {onShare && (
            <button
              onClick={() => setShowShareModal(true)}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition-colors text-sm md:text-base"
            >
              Share Results
            </button>
          )}
        </div>
      </div>

      {/* Share Modal */}
      {showShareModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-slate-900 border-2 border-cyan-600 rounded-lg p-4 md:p-6 max-w-lg w-full">
            <h2 className="text-xl md:text-2xl font-bold text-cyan-400 mb-4">Share Your Results</h2>

            <div className="mb-4">
              <label className="block text-sm text-slate-300 mb-2">
                Add a comment (optional):
              </label>
              <textarea
                value={shareComment}
                onChange={(e) => setShareComment(e.target.value)}
                placeholder="How did your crisis management go?"
                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-white placeholder-slate-500 resize-none focus:outline-none focus:border-cyan-500"
                rows={4}
              />
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded p-3 mb-4">
              <div className="text-xs text-slate-500 mb-1">Auto-added footer:</div>
              <div className="text-sm text-slate-300 font-mono">{generateShorthandSummary()}</div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowShareModal(false);
                  setShareComment('');
                }}
                disabled={isSharing}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold py-2 rounded transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleShare}
                disabled={isSharing}
                className="flex-1 bg-cyan-600 hover:bg-cyan-700 text-white font-bold py-2 rounded transition-colors disabled:opacity-50"
              >
                {isSharing ? 'Posting...' : 'Post Comment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
