import React, { useState } from 'react';
import { X, Sparkles, Image as ImageIcon, Upload, Download, Send, Loader2, AlertCircle } from 'lucide-react';
import { getAuthHeaders } from '../utils/firebase';

interface ImageGenModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInjectImageToChat?: (imageUrl: string, prompt: string) => void;
  currentOcularFrame?: string | null;
}

export const ImageGenModal: React.FC<ImageGenModalProps> = ({
  isOpen,
  onClose,
  onInjectImageToChat,
  currentOcularFrame,
}) => {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [imageSize, setImageSize] = useState<'1K' | '512px' | '2K' | '4K'>('1K');
  const [referenceImage, setReferenceImage] = useState<string | null>(currentOcularFrame || null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      setReferenceImage(evt.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedImageUrl(null);

    try {
      const res = await fetch('/api/generate-image', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio,
          imageSize,
          base64Image: referenceImage || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to synthesize image');
      }

      setGeneratedImageUrl(data.imageUrl);
    } catch (err: any) {
      console.error("Image generation error:", err);
      setErrorMsg(err.message || 'Image generation failed. Ensure your server has API key configured.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!generatedImageUrl) return;
    const a = document.createElement('a');
    a.href = generatedImageUrl;
    a.download = `jai_visual_forge_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleInject = () => {
    if (!generatedImageUrl) return;
    if (onInjectImageToChat) {
      onInjectImageToChat(generatedImageUrl, prompt);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-cyan-500/40 bg-[#0a081e] text-slate-100 shadow-[0_0_50px_rgba(0,255,255,0.25)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">Visual Forge (Nano Banana 2)</h3>
              <p className="text-[10px] text-cyan-300 font-mono">Image Generation & Editing (gemini-3.1-flash-image)</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg text-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form & Workspace */}
        <div className="p-6 overflow-y-auto custom-scroll space-y-5">
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="block text-xs font-mono font-semibold uppercase text-cyan-300 mb-1.5">
                Image Prompt
              </label>
              <textarea
                rows={2}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. A hyper-futuristic holographic mandala floating in deep space, cosmic nebula..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
              />
            </div>

            {/* Parameters Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Aspect Ratio
                </label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Portrait</option>
                  <option value="4:3">4:3 Standard</option>
                  <option value="3:4">3:4 Vertical</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Target Resolution
                </label>
                <select
                  value={imageSize}
                  onChange={(e) => setImageSize(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  <option value="1K">1K Standard</option>
                  <option value="512px">512px Fast</option>
                  <option value="2K">2K High-Def</option>
                  <option value="4K">4K Ultra</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Reference / Edit
                </label>
                <label className="flex items-center justify-center gap-1.5 w-full bg-slate-900 border border-dashed border-slate-700 hover:border-cyan-400 text-slate-300 text-xs rounded-lg p-2 font-mono cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span className="truncate">{referenceImage ? 'Image Loaded' : 'Upload Image'}</span>
                  <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
            </div>

            {referenceImage && (
              <div className="flex items-center gap-2 p-2 bg-slate-900/60 rounded-lg border border-slate-800 text-xs">
                <img src={referenceImage} alt="Reference" className="w-10 h-10 object-cover rounded-md" />
                <span className="text-[11px] text-slate-400 font-mono flex-1">Image-to-Image edit context active</span>
                <button
                  type="button"
                  onClick={() => setReferenceImage(null)}
                  className="text-red-400 hover:text-red-300 text-xs font-mono"
                >
                  Remove
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-bold text-xs font-mono tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing Image...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Forge Image</span>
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

          {/* Generated Result Preview */}
          {generatedImageUrl && (
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="rounded-xl overflow-hidden border border-cyan-500/40 shadow-2xl max-h-80 flex items-center justify-center bg-black/60">
                <img
                  src={generatedImageUrl}
                  alt="Generated visual"
                  className="max-h-80 w-auto object-contain"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={handleDownload}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>

                <button
                  onClick={handleInject}
                  className="px-4 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold font-mono rounded-lg flex items-center gap-1.5 cursor-pointer shadow-md"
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
