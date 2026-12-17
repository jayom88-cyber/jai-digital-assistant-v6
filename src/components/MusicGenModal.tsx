import React, { useState } from 'react';
import { X, Music, Sparkles, Loader2, Download, Send, AlertCircle, Play, Pause } from 'lucide-react';
import { getAuthHeaders } from '../utils/firebase';

interface MusicGenModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInjectAudioToChat?: (audioBlobUrl: string, prompt: string, lyrics?: string) => void;
}

export const MusicGenModal: React.FC<MusicGenModalProps> = ({
  isOpen,
  onClose,
  onInjectAudioToChat,
}) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setIsGenerating(true);
    setErrorMsg(null);
    setAudioUrl(null);
    setLyrics('');

    try {
      const res = await fetch('/api/generate-music', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prompt: prompt.trim() }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Music synthesis failed');
      }

      // Convert base64 audio to Blob URL
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);

      setAudioUrl(url);
      setLyrics(data.lyrics || '');
    } catch (err: any) {
      console.error("Music generation error:", err);
      setErrorMsg(err.message || 'Music synthesis failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `jai_lyria_track_${Date.now()}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleInject = () => {
    if (!audioUrl) return;
    if (onInjectAudioToChat) {
      onInjectAudioToChat(audioUrl, prompt, lyrics);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-xl max-h-[90vh] rounded-2xl border border-purple-500/40 bg-[#0a081e] text-slate-100 shadow-[0_0_50px_rgba(168,85,247,0.25)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-purple-500/20 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-2.5">
            <Music className="w-5 h-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">Audio Forge (Lyria 3 Music)</h3>
              <p className="text-[10px] text-purple-300 font-mono">Neural Track Synthesis (lyria-3-clip-preview)</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg text-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto custom-scroll space-y-5">
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="block text-xs font-mono font-semibold uppercase text-purple-300 mb-1.5">
                Music & Mood Prompt
              </label>
              <textarea
                rows={2}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Ambient cyberpunk synths with deep sub-bass and ethereal flute melodies, 110 BPM..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-400 font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs font-mono tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing Audio Stream...</span>
                </>
              ) : (
                <>
                  <Music className="w-4 h-4" />
                  <span>Generate Track (30s)</span>
                </>
              )}
            </button>
          </form>

          {/* Error Banner */}
          {errorMsg && (
            <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Audio Player Preview */}
          {audioUrl && (
            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="p-4 bg-slate-900/80 rounded-xl border border-purple-500/30 space-y-2">
                <audio controls src={audioUrl} className="w-full" />
                {lyrics && (
                  <div className="text-xs text-slate-300 font-mono italic p-2 bg-black/40 rounded border border-slate-800">
                    "{lyrics}"
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={handleDownload}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download WAV</span>
                </button>

                <button
                  onClick={handleInject}
                  className="px-4 py-1.5 bg-purple-500 hover:bg-purple-400 text-slate-950 font-bold text-xs font-mono rounded-lg flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Add to Chat Stream</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
