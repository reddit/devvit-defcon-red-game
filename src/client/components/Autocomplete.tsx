import { useEffect, useRef } from 'react';

export interface AutocompleteSuggestion {
  value: string;
  label: string;
  description?: string;
  category?: string;
}

interface AutocompleteProps {
  suggestions: AutocompleteSuggestion[];
  selectedIndex: number;
  onSelect: (suggestion: AutocompleteSuggestion) => void;
  position: { top: number; left: number };
}

export function Autocomplete({ suggestions, selectedIndex, onSelect, position }: AutocompleteProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // Scroll selected item into view
  useEffect(() => {
    if (listRef.current) {
      const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [selectedIndex]);

  if (suggestions.length === 0) return null;

  return (
    <div
      ref={listRef}
      className="absolute bg-slate-800 border border-slate-600 rounded-lg shadow-2xl max-h-64 overflow-y-auto z-50"
      style={{
        bottom: `${position.top}px`,
        left: `${position.left}px`,
        minWidth: '300px',
      }}
    >
      {suggestions.map((suggestion, index) => (
        <button
          key={suggestion.value}
          onClick={() => onSelect(suggestion)}
          className={`w-full px-4 py-2 text-left transition-colors ${
            index === selectedIndex
              ? 'bg-blue-600 text-white'
              : 'text-slate-200 hover:bg-slate-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold">{suggestion.label}</span>
            {suggestion.category && (
              <span className="text-xs opacity-60 uppercase">{suggestion.category}</span>
            )}
          </div>
          {suggestion.description && (
            <div className="text-xs opacity-75 mt-0.5">{suggestion.description}</div>
          )}
        </button>
      ))}
    </div>
  );
}
