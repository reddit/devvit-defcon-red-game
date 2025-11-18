import { useState, useRef, useEffect } from 'react';
import { HotlineDialogue } from '../../shared/types/api';

interface HotlinePanelProps {
  sessionId: string;
  activeHotlines: HotlineDialogue[];
  tMinusSeconds: number;
  onClose: () => void;
}

const COUNTRY_COLORS = {
  Russia: '#dc2626',
  China: '#eab308',
  DPRK: '#1e3a8a',
};

const COUNTRY_FLAGS = {
  Russia: '🇷🇺',
  China: '🇨🇳',
  DPRK: '🇰🇵',
};

export function HotlinePanel({ sessionId, activeHotlines, tMinusSeconds, onClose }: HotlinePanelProps) {
  const [selectedCountry, setSelectedCountry] = useState<'Russia' | 'China' | 'DPRK'>(
    activeHotlines[0]?.country || 'Russia'
  );
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const selectedHotline = activeHotlines.find((h) => h.country === selectedCountry);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedHotline?.messages.length]);

  const sendMessage = async () => {
    if (!message.trim() || sending) return;

    setSending(true);
    setResult(null);

    try {
      const response = await fetch('/api/game/hotline/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          country: selectedCountry,
          message: message.trim(),
        }),
      });

      const data = await response.json();

      if (data.success) {
        setResult('Message sent');
        setMessage('');
      } else {
        setResult(data.message || 'Failed to send message');
      }
    } catch (error) {
      setResult('Error sending message');
      console.error('[HOTLINE] Send error:', error);
    } finally {
      setSending(false);
      setTimeout(() => setResult(null), 3000);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (activeHotlines.length === 0) {
    return (
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="bg-gray-900 border border-gray-700 rounded-lg p-8 max-w-md">
          <h2 className="text-xl font-bold mb-4 text-red-500">No Active Hotlines</h2>
          <p className="text-gray-300 mb-4">No international hotlines are currently open.</p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-lg w-full max-w-4xl h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-xl font-bold text-red-500">International Hotlines</h2>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white text-sm"
          >
            Close (ESC)
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 p-4 border-b border-gray-700 bg-gray-800/50">
          {activeHotlines.map((hotline) => (
            <button
              key={hotline.country}
              onClick={() => setSelectedCountry(hotline.country)}
              className={`px-4 py-2 rounded transition-colors ${
                selectedCountry === hotline.country
                  ? 'bg-gray-700 text-white border-2'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700 border-2 border-transparent'
              }`}
              style={{
                borderColor:
                  selectedCountry === hotline.country ? COUNTRY_COLORS[hotline.country] : 'transparent',
              }}
            >
              <span className="mr-2">{COUNTRY_FLAGS[hotline.country]}</span>
              {hotline.country}
              {hotline.messages.length > 0 && (
                <span className="ml-2 text-xs bg-gray-600 px-2 py-0.5 rounded">
                  {hotline.messages.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {selectedHotline?.messages.length === 0 ? (
            <div className="text-center text-gray-500 mt-8">
              <p>Hotline established with {selectedCountry}</p>
              <p className="text-sm mt-2">Type a message to begin communication</p>
            </div>
          ) : (
            selectedHotline?.messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3 rounded-lg ${
                  msg.role === 'player'
                    ? 'bg-blue-900/30 border-l-4 border-blue-500 ml-8'
                    : 'bg-gray-800/50 border-l-4 mr-8'
                }`}
                style={{
                  borderLeftColor: msg.role === 'foreign' ? COUNTRY_COLORS[selectedCountry] : undefined,
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-gray-400">
                    {msg.role === 'player' ? 'YOU (POTUS)' : `${selectedCountry} REPRESENTATIVE`}
                  </span>
                  <span className="text-xs text-gray-500">
                    T-{Math.floor(msg.tMinus / 60)}:{String(msg.tMinus % 60).padStart(2, '0')}
                  </span>
                </div>
                <p className="text-gray-200 text-sm whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-4 border-t border-gray-700 bg-gray-800/50">
          {result && (
            <div
              className={`mb-2 text-sm p-2 rounded ${
                result.includes('sent') ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'
              }`}
            >
              {result}
            </div>
          )}
          <div className="flex gap-2">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder={`Type message to ${selectedCountry}... (Enter to send, Shift+Enter for new line)`}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white placeholder-gray-500 resize-none focus:outline-none focus:border-gray-600"
              rows={3}
              disabled={sending}
            />
            <button
              onClick={sendMessage}
              disabled={!message.trim() || sending}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 rounded text-white font-semibold transition-colors"
              style={{
                backgroundColor: message.trim() && !sending ? COUNTRY_COLORS[selectedCountry] : undefined,
              }}
            >
              {sending ? 'Sending...' : `Send to ${COUNTRY_FLAGS[selectedCountry]} ${selectedCountry}`}
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Messages sent here are visible to your advisors but private from other nations
          </p>
        </div>
      </div>
    </div>
  );
}
