import React, { useState, useEffect, useRef } from 'react';
import { X, Video, Sparkles, Loader2, Download, Send, AlertCircle, Play, Film } from 'lucide-react';
import { getAuthHeaders } from '../utils/firebase';

interface VideoGenModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInjectVideoToChat?: (videoBlobUrl: string, prompt: string) => void;
  currentOcularFrame?: string | null;
}

export const VideoGenModal: React.FC<VideoGenModalProps> = ({
  isOpen,
  onClose,
  onInjectVideoToChat,
  currentOcularFrame,
}) => {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [isGenerating, setIsGenerating] = useState(false);
  const [pollStatus, setPollStatus] = useState<string>('');
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pollIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const handleStartGeneration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setIsGenerating(true);
    setErrorMsg(null);
    setVideoBlobUrl(null);
    setPollStatus('Submitting generation pipeline to Veo 3...');

    try {
      // Step 1: Start operation
      const res = await fetch('/api/generate-video', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio,
          resolution,
          base64Image: currentOcularFrame || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to submit video generation request');
      }

      const operationName = data.operationName;
      pollVideoProgress(operationName);
    } catch (err: any) {
      console.error("Video initiation error:", err);
      setErrorMsg(err.message || 'Video generation failed.');
      setIsGenerating(false);
    }
  };

  const pollVideoProgress = (operationName: string) => {
    let attempts = 0;
    const reassuranceMessages = [
      "Veo 3: Synthesizing continuous neural camera trajectory...",
      "Veo 3: Rendering lighting coherency and physical dynamics...",
      "Veo 3: Denoising spatio-temporal video latent frames...",
      "Veo 3: Assembling high-definition motion frames...",
      "Veo 3: Finalizing video encoding..."
    ];

    pollIntervalRef.current = window.setInterval(async () => {
      attempts++;
      const msgIndex = Math.min(Math.floor(attempts / 2), reassuranceMessages.length - 1);
      setPollStatus(reassuranceMessages[msgIndex]);

      try {
        const pollRes = await fetch('/api/video-status', {
          method: 'POST',
          headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ operationName }),
        });

        const statusData = await pollRes.json();
        if (statusData.done) {
          clearInterval(pollIntervalRef.current!);
          setPollStatus('Video rendering complete! Streaming MP4 payload...');
          await downloadCompletedVideo(operationName);
        }
      } catch (err: any) {
        console.warn("Poll check error:", err);
      }
    }, 6000);
  };

  const downloadCompletedVideo = async (operationName: string) => {
    try {
      const downloadRes = await fetch('/api/video-download', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ operationName }),
      });

      if (!downloadRes.ok) {
        throw new Error('Failed to retrieve synthesized video stream');
      }

      const blob = await downloadRes.blob();
      const url = URL.createObjectURL(blob);
      setVideoBlobUrl(url);
      setPollStatus('');
      setIsGenerating(false);
    } catch (err: any) {
      console.error("Download error:", err);
      setErrorMsg(err.message || 'Error downloading video');
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!videoBlobUrl) return;
    const a = document.createElement('a');
    a.href = videoBlobUrl;
    a.download = `jai_veo_motion_${Date.now()}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleInject = () => {
    if (!videoBlobUrl) return;
    if (onInjectVideoToChat) {
      onInjectVideoToChat(videoBlobUrl, prompt);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-cyan-500/40 bg-[#0a081e] text-slate-100 shadow-[0_0_50px_rgba(0,255,255,0.25)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-2.5">
            <Film className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">Motion Forge (Veo 3)</h3>
              <p className="text-[10px] text-cyan-300 font-mono">Text-to-Video Synthesis Engine (veo-3.1)</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg text-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto custom-scroll space-y-5">
          <form onSubmit={handleStartGeneration} className="space-y-4">
            <div>
              <label className="block text-xs font-mono font-semibold uppercase text-cyan-300 mb-1.5">
                Motion Prompt
              </label>
              <textarea
                rows={2}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Cinematic camera orbiting an ancient luminescent glyph carved into obsidian bedrock, volumetric lighting..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Aspect Ratio
                </label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  <option value="16:9">16:9 Cinematic Landscape</option>
                  <option value="9:16">9:16 Mobile Portrait</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Resolution
                </label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  <option value="720p">720p High Def</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold text-xs font-mono tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing Video Stream...</span>
                </>
              ) : (
                <>
                  <Video className="w-4 h-4" />
                  <span>Synthesize Motion</span>
                </>
              )}
            </button>
          </form>

          {/* Loading Reassurance Banner */}
          {isGenerating && (
            <div className="bg-indigo-950/40 border border-indigo-500/40 rounded-xl p-4 text-xs font-mono space-y-2">
              <div className="flex items-center gap-2 text-indigo-300 font-bold">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Video Generation in Progress</span>
              </div>
              <p className="text-slate-300 text-[11px] leading-relaxed">
                {pollStatus || 'Processing neural video frames. Video diffusion takes approximately 1-2 minutes.'}
              </p>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Video Player Preview */}
          {videoBlobUrl && (
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="rounded-xl overflow-hidden border border-indigo-500/40 shadow-2xl bg-black">
                <video
                  src={videoBlobUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-80 object-contain mx-auto"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={handleDownload}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </button>

                <button
                  onClick={handleInject}
                  className="px-4 py-1.5 bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold font-mono rounded-lg flex items-center gap-1.5 cursor-pointer shadow-md"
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
