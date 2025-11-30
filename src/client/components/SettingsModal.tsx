import { useState } from 'react';

interface SettingsModalProps {
  sessionId: string;
  currentGender: 'male' | 'female' | 'nonbinary' | undefined;
  onClose: () => void;
  onGenderChange?: (gender: 'male' | 'female' | 'nonbinary') => void;
}

export function SettingsModal({ sessionId, currentGender, onClose, onGenderChange }: SettingsModalProps) {
  const [selectedGender, setSelectedGender] = useState<'male' | 'female' | 'nonbinary'>(
    currentGender || 'male'
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);

    try {
      // Send the /gender command to the backend
      const response = await fetch('/api/game/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          question: `/gender ${selectedGender}`,
        }),
      });

      if (response.ok) {
        // Notify parent of the change
        if (onGenderChange) {
          onGenderChange(selectedGender);
        }
        // Close modal after a brief delay
        setTimeout(() => {
          onClose();
        }, 500);
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to update gender preference');
      }
    } catch (err) {
      console.error('Error updating gender preference:', err);
      setError('Network error');
    } finally {
      setIsSaving(false);
    }
  };

  const genderOptions = [
    { value: 'male', label: 'Male', description: 'Mr. President / Sir' },
    { value: 'female', label: 'Female', description: 'Madam President / Ma\'am' },
    { value: 'nonbinary', label: 'Non-binary', description: 'President' },
  ] as const;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="max-w-md w-full rounded-lg border-2 border-cyan-600 bg-slate-900 p-6 animate-fade-in">
        {/* Title */}
        <h2 className="text-xl font-bold text-cyan-400 mb-4">Settings</h2>

        {/* Error message */}
        {error && (
          <div className="bg-red-900/40 border border-red-600 rounded p-3 mb-4">
            <p className="text-red-300 text-sm">{error}</p>
          </div>
        )}

        {/* Gender Preference Section */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-slate-300 mb-3">Salutation Preference</h3>
          <div className="space-y-2">
            {genderOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => setSelectedGender(option.value)}
                disabled={isSaving}
                className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
                  selectedGender === option.value
                    ? 'border-cyan-500 bg-cyan-900/40'
                    : 'border-slate-700 bg-slate-800 hover:border-slate-600'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">{option.label}</div>
                    <div className="text-sm text-slate-400">{option.description}</div>
                  </div>
                  {selectedGender === option.value && (
                    <svg className="w-5 h-5 text-cyan-400" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                        clipRule="evenodd"
                      />
                    </svg>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={isSaving}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex-1 bg-cyan-600 hover:bg-cyan-700 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
