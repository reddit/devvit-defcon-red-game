import { Advisor } from '../../shared/types/api';

interface ParticipantsModalProps {
  advisors: Record<string, Advisor>;
  onClose: () => void;
}

// Map advisor IDs to their specialty tags
const specialtyTags: Record<string, string> = {
  walker: 'TACTICAL',
  baerington: 'DIPLOMATIC',
  brady: 'STRATCOM',
  secdef: 'CONTINUITY',
  cjcs: 'JOINT CHIEFS',
  dni: 'INTEL',
  park: 'CYBER',
  counsel: 'LEGAL',
  fema: 'CIVILIAN',
  foreign: 'INTL',
};

export function ParticipantsModal({ advisors, onClose }: ParticipantsModalProps) {
  const advisorList = Object.values(advisors);

  // Split by actual inMeeting status from game state
  const inCallAdvisors = advisorList.filter(a => a.inMeeting && a.alive);
  const availableAdvisors = advisorList.filter(a => !a.inMeeting && a.alive);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-2">
      <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-md w-full shadow-2xl max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="border-b border-slate-700 p-2 flex items-center justify-between flex-shrink-0">
          <h2 className="text-sm font-semibold text-white">
            Conference Participants
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors p-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Participant List - Scrollable */}
        <div className="p-2 space-y-2 overflow-y-auto flex-1 min-h-0">
          {/* You (Player) */}
          <div className="bg-slate-800 rounded p-2 border border-slate-700">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-white">You</div>
              <div className="px-1.5 py-0.5 bg-blue-600/20 border border-blue-600/30 rounded text-xs text-blue-400 font-medium">
                POTUS
              </div>
            </div>
          </div>

          {/* Advisors In Call */}
          {inCallAdvisors.length > 0 && (
            <>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mt-2 mb-1">
                In Call ({inCallAdvisors.length})
              </div>
              {inCallAdvisors.map((advisor) => (
                <div
                  key={advisor.id}
                  className="bg-slate-800 rounded p-2 border border-slate-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-white truncate">{advisor.name}</div>
                      <div className="text-xs text-slate-400 truncate">{advisor.role}</div>
                    </div>
                    <div className="px-1.5 py-0.5 bg-slate-700/50 rounded text-xs text-slate-300 font-medium whitespace-nowrap">
                      {specialtyTags[advisor.id] || 'ADVISOR'}
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* Available Advisors */}
          {availableAdvisors.length > 0 && (
            <>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mt-3 mb-1">
                Available (Type @name to summon)
              </div>
              {availableAdvisors.map((advisor) => (
                <div
                  key={advisor.id}
                  className="bg-slate-800/50 rounded p-2 border border-slate-700/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-300 truncate">{advisor.name}</div>
                      <div className="text-xs text-slate-500 truncate">{advisor.role}</div>
                    </div>
                    <div className="px-1.5 py-0.5 bg-slate-700/30 rounded text-xs text-slate-400 font-medium whitespace-nowrap">
                      {specialtyTags[advisor.id] || 'ADVISOR'}
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-700 p-2 bg-slate-800/50 flex-shrink-0">
          <p className="text-xs text-slate-400 text-center">
            Use @mentions to bring advisors into the call
          </p>
        </div>
      </div>
    </div>
  );
}
