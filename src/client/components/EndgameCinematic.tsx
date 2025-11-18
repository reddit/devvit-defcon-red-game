import { useState, useEffect } from 'react';
import { GameOutcome } from '../../shared/types/game';

interface EndgameCinematicProps {
  outcome: GameOutcome;
  onComplete: () => void; // Callback when cinematic finishes
}

interface TimelineEntry {
  title: string;
  description: string;
  imageUrl?: string; // Placeholder for future AI-generated images
}

/**
 * EndgameCinematic displays a timeline of consequences
 * Shows: Next day, 1 week, 1 month, 1 year, 5 years after the crisis
 */
export const EndgameCinematic = ({ outcome, onComplete }: EndgameCinematicProps) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);

  // Generate timeline based on outcome
  const timeline = generateTimeline(outcome);

  // Auto-advance every 6 seconds
  useEffect(() => {
    if (!isAutoPlaying) return;

    const timer = setTimeout(() => {
      if (currentSlide < timeline.length - 1) {
        setCurrentSlide(currentSlide + 1);
      } else {
        // Finished cinematic
        setIsAutoPlaying(false);
      }
    }, 6000); // 6 seconds per slide

    return () => clearTimeout(timer);
  }, [currentSlide, isAutoPlaying, timeline.length]);

  const handleNext = () => {
    if (currentSlide < timeline.length - 1) {
      setCurrentSlide(currentSlide + 1);
      setIsAutoPlaying(false); // Stop auto-play when user manually navigates
    }
  };

  const handlePrevious = () => {
    if (currentSlide > 0) {
      setCurrentSlide(currentSlide - 1);
      setIsAutoPlaying(false);
    }
  };

  const handleSkip = () => {
    onComplete();
  };

  const entry = timeline[currentSlide];
  const progress = ((currentSlide + 1) / timeline.length) * 100;

  return (
    <div className="fixed inset-0 bg-black z-50 flex items-center justify-center">
      {/* Timeline slide */}
      <div className="max-w-4xl w-full px-8">
        {/* Progress bar */}
        <div className="mb-8">
          <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-500 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 mt-2 text-right">
            {currentSlide + 1} / {timeline.length}
          </div>
        </div>

        {/* Image placeholder */}
        <div className="mb-6 aspect-video bg-slate-900 rounded-lg border-2 border-slate-700 flex items-center justify-center overflow-hidden">
          {entry.imageUrl ? (
            <img src={entry.imageUrl} alt={entry.title} className="w-full h-full object-cover" />
          ) : (
            <div className="text-center p-8">
              <div className="text-6xl mb-4">🎬</div>
              <div className="text-slate-600 text-sm">AI-generated image placeholder</div>
            </div>
          )}
        </div>

        {/* Title and description */}
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-white mb-4">{entry.title}</h2>
          <p className="text-lg text-slate-300 leading-relaxed">{entry.description}</p>
        </div>

        {/* Navigation buttons */}
        <div className="flex items-center justify-between">
          <button
            onClick={handlePrevious}
            disabled={currentSlide === 0}
            className={`px-6 py-2 rounded font-semibold transition-colors ${
              currentSlide === 0
                ? 'bg-slate-800 text-slate-600 cursor-not-allowed'
                : 'bg-slate-700 hover:bg-slate-600 text-white'
            }`}
          >
            ← Previous
          </button>

          <button
            onClick={handleSkip}
            className="px-6 py-2 rounded font-semibold bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors"
          >
            Skip to Results
          </button>

          {currentSlide < timeline.length - 1 ? (
            <button
              onClick={handleNext}
              className="px-6 py-2 rounded font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
            >
              Next →
            </button>
          ) : (
            <button
              onClick={onComplete}
              className="px-6 py-2 rounded font-semibold bg-green-600 hover:bg-green-500 text-white transition-colors"
            >
              View Results
            </button>
          )}
        </div>

        {/* Auto-play indicator */}
        {isAutoPlaying && currentSlide < timeline.length - 1 && (
          <div className="text-center mt-4 text-sm text-slate-500">
            Auto-advancing in {6 - (Date.now() % 6000) / 1000 | 0}s...
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Generate timeline entries based on game outcome
 */
function generateTimeline(outcome: GameOutcome): TimelineEntry[] {
  const timeline: TimelineEntry[] = [];

  // Determine crisis severity
  const isFalseAlarm = outcome.threatType === 'false_alarm';
  const isNuclearWar = outcome.globalWar;
  const chicagoDestroyed = outcome.chicagoOutcome === 'nuclear_detonation';
  const chicagoDamaged = outcome.chicagoOutcome === 'partial';

  // Next Day
  if (isFalseAlarm && !isNuclearWar) {
    timeline.push({
      title: 'Next Day',
      description: 'Emergency services stand down. The public learns the threat was a false alarm. Questions swirl about how the most advanced early warning systems could fail so catastrophically.',
    });
  } else if (isNuclearWar) {
    timeline.push({
      title: 'Next Day',
      description: 'The exchange is complete. Over 2,000 nuclear weapons have detonated across three continents. Communications are fragmentary. The sky is dark with ash and debris.',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: 'Next Day',
      description: 'The mushroom cloud over Chicago is visible from orbit. First responders cannot enter the blast zone. Radiation detectors across the Midwest show elevated readings. The death toll is estimated in the millions.',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: 'Next Day',
      description: 'Downtown Chicago is devastated. Thousands are dead or missing. The failed warhead prevented nuclear detonation, but the kinetic impact and conventional explosives caused catastrophic damage.',
    });
  } else {
    timeline.push({
      title: 'Next Day',
      description: 'Chicago wakes to news of the crisis that almost destroyed their city. Streets are empty as residents process how close they came to annihilation. The successful intercept is hailed as a miracle.',
    });
  }

  // 1 Week Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Week Later',
      description: 'Nuclear winter begins. Temperatures drop globally as atmospheric debris blocks sunlight. Starvation and disease spread. Governments have ceased to exist as organized entities. Human population: unknown.',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Week Later',
      description: 'International investigations confirm: the "threat" never existed. The nuclear strikes you authorized killed millions in response to a sensor error. Your name becomes synonymous with the greatest mistake in human history.',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Week Later',
      description: 'Refugees flee the Midwest as radioactive fallout spreads. International aid pours in. You address the nation from a secure bunker, but calls for your resignation grow louder.',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Week Later',
      description: 'The rebuild begins in Chicago. Analysts determine the missile was unarmed or malfunctioned. While thousands died, it could have been millions. The international community debates response options.',
    });
  } else {
    timeline.push({
      title: '1 Week Later',
      description: 'NORAD releases footage of the successful intercept. The world breathes a collective sigh of relief. Diplomatic channels work overtime to prevent escalation. A new Cold War mentality takes hold.',
    });
  }

  // 1 Month Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Month Later',
      description: 'Survivors huddle in underground shelters. Surface radiation levels remain lethal. Agriculture is impossible. The electromagnetic pulses have destroyed most electronics. Human civilization has been reset to a pre-industrial state.',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Month Later',
      description: 'War crimes tribunals are proposed. Your cabinet has abandoned you. Historians will debate for generations whether you were a warmonger or simply made the worst decision possible under impossible pressure.',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Month Later',
      description: 'The Chicago Exclusion Zone is established. 10 million people are displaced. The economic impact reverberates globally. If you launched retaliatory strikes, international tensions remain at breaking point.',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Month Later',
      description: 'Emergency repairs continue in Chicago. The attack galvanizes support for missile defense expansion. Your approval rating depends heavily on how you managed the crisis and what retaliation, if any, you authorized.',
    });
  } else {
    timeline.push({
      title: '1 Month Later',
      description: 'Congress passes emergency funding for missile defense. Your decisions during the crisis are analyzed by military academies worldwide. You either emerge as a decisive leader or a reckless gambler, depending on your choices.',
    });
  }

  // 1 Year Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Year Later',
      description: 'The human population has declined by 90%. Small groups of survivors struggle to find food and clean water. The concept of "government" or "nation" no longer exists. The nuclear winter continues.',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Year Later',
      description: 'Memorials are erected for the millions who died in your mistaken nuclear strikes. The political fallout ensures your party loses power for a generation. You are remembered as the president who started a war over nothing.',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Year Later',
      description: 'Chicago is a ghost city. The psychological trauma affects the entire nation. Your legacy is forever tied to the day nuclear fire returned to Earth. Economic recession grips the world.',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Year Later',
      description: 'Chicago is partially rebuilt. Memorials honor the thousands who died. Your crisis management is studied extensively. International relations have fundamentally shifted based on your response.',
    });
  } else {
    timeline.push({
      title: '1 Year Later',
      description: 'A new era of missile defense begins. The near-miss over Chicago serves as a wake-up call to the world. Your leadership during those 20 minutes defines your presidency and shapes nuclear policy for decades.',
    });
  }

  // 5 Years Later
  if (isNuclearWar) {
    timeline.push({
      title: '5 Years Later',
      description: 'Human extinction is imminent. Scattered bands of survivors face starvation as the nuclear winter persists. The great cities are radioactive ruins. Earth will take millennia to recover. You are remembered by no one, because there is no one left to remember.',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '5 Years Later',
      description: 'The recovered nations have rebuilt, but the scars remain. Your name is a curse word. Children learn about your mistake as the ultimate cautionary tale. Early warning systems are redesigned with multiple redundancies. The dead number in the millions.',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '5 Years Later',
      description: 'A new Chicago rises beyond the Exclusion Zone. The old city remains a radioactive memorial. Your decisions during those 20 minutes are still debated. Did you save millions with your choices, or did your mistakes cost thousands their lives?',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '5 Years Later',
      description: 'Chicago has rebuilt. The scars of the attack are still visible, but life goes on. Your crisis management becomes a case study in leadership under pressure. History judges you by the lives saved and the escalation avoided.',
    });
  } else {
    timeline.push({
      title: '5 Years Later',
      description: 'The successful intercept is celebrated as a triumph of technology and decisive leadership. Chicago thrives. Your name is associated with the day nuclear war was prevented. Or perhaps you are remembered for escalating unnecessarily. History is written by your choices.',
    });
  }

  return timeline;
}
