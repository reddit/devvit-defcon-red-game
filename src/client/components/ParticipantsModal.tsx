import { Advisor } from '../../shared/types/api';

interface ParticipantsModalProps {
  advisors: Record<string, Advisor>;
  onClose: () => void;
}

export function ParticipantsModal({ advisors, onClose }: ParticipantsModalProps) {
  const advisorList = Object.values(advisors);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-md w-full shadow-2xl">
        {/* Header */}
        <div className="border-b border-slate-700 p-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Conference Participants
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Participant List */}
        <div className="p-4 space-y-3">
          {/* You (Player) */}
          <div className="bg-slate-800 rounded-lg p-3 border border-slate-700">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-medium text-white">You</div>
                <div className="text-sm text-slate-400 mt-1">
                  President of the United States
                </div>
              </div>
              <div className="px-2 py-1 bg-blue-600/20 border border-blue-600/30 rounded text-xs text-blue-400 font-medium">
                POTUS
              </div>
            </div>
          </div>

          {/* Advisors */}
          {advisorList.map((advisor) => (
            <div
              key={advisor.id}
              className="bg-slate-800 rounded-lg p-3 border border-slate-700"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-medium text-white">{advisor.name}</div>
                  <div className="text-sm text-slate-400 mt-1">{advisor.role}</div>
                  <div className="flex items-center gap-2 mt-2">
                    <div className="flex items-center gap-1">
                      <div
                        className={`w-2 h-2 rounded-full ${
                          advisor.alive ? 'bg-green-500' : 'bg-red-500'
                        }`}
                      />
                      <span className="text-xs text-slate-500">
                        {advisor.alive ? 'Active' : 'Unavailable'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Stress: {Math.round(advisor.stress * 100)}%
                    </div>
                  </div>
                </div>
                <div className="px-2 py-1 bg-slate-700/50 rounded text-xs text-slate-300 font-medium">
                  {advisor.id === 'walker' && 'TACTICAL'}
                  {advisor.id === 'baerington' && 'DIPLOMATIC'}
                  {advisor.id === 'brady' && 'MILITARY'}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-700 p-4 bg-slate-800/50">
          <p className="text-xs text-slate-400 text-center">
            All participants can see all messages in this conference call
          </p>
        </div>
      </div>
    </div>
  );
}
