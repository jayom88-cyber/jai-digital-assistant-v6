import React, { useState } from 'react';
import { X, User, LogIn, LogOut, ShieldCheck, Database, CheckCircle, AlertCircle, Sparkles } from 'lucide-react';
import { loginWithGoogle, loginAnonymously, logoutUser } from '../utils/firebase';
import { User as FirebaseUser } from 'firebase/auth';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: FirebaseUser | null;
  onUserChange?: (user: FirebaseUser | null) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUserChange,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const user = await loginWithGoogle();
      if (onUserChange) onUserChange(user);
      onClose();
    } catch (err: any) {
      console.error("Google Login Error:", err);
      setErrorMsg(err.message || 'Google Sign-In was cancelled or failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAnonLogin = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const user = await loginAnonymously();
      if (onUserChange) onUserChange(user);
      onClose();
    } catch (err: any) {
      console.error("Anonymous Auth Error:", err);
      setErrorMsg(err.message || 'Anonymous login failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    setIsLoading(true);
    try {
      await logoutUser();
      if (onUserChange) onUserChange(null);
      onClose();
    } catch (err: any) {
      console.error("Logout Error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#0a081e] text-slate-100 shadow-[0_0_50px_rgba(0,255,255,0.25)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">Sovereign Profile</h3>
              <p className="text-[10px] text-cyan-300 font-mono">Firebase Auth & Firestore Synchronization</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg text-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {currentUser ? (
            /* Logged In State */
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 bg-slate-900/80 rounded-xl border border-cyan-500/30">
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={currentUser.displayName || 'User'}
                    className="w-12 h-12 rounded-full border border-cyan-400"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 font-bold">
                    <User className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold text-white truncate">
                    {currentUser.displayName || 'Anonymous Traveler'}
                  </h4>
                  <p className="text-xs text-slate-400 font-mono truncate">
                    {currentUser.email || `UID: ${currentUser.uid.slice(0, 12)}...`}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-mono mt-1">
                    <CheckCircle className="w-3 h-3" />
                    <span>Firestore Synced & Encrypted</span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-black/40 rounded-lg border border-slate-800 text-xs font-mono space-y-1 text-slate-400">
                <div className="flex justify-between">
                  <span>Authentication Provider:</span>
                  <span className="text-cyan-300 font-bold">{currentUser.isAnonymous ? 'Anonymous' : 'Google Auth'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cloud Database:</span>
                  <span className="text-emerald-400">Connected</span>
                </div>
              </div>

              <button
                onClick={handleLogout}
                disabled={isLoading}
                className="w-full py-2.5 rounded-xl border border-red-500/40 bg-red-600/10 hover:bg-red-600/20 text-red-300 text-xs font-bold font-mono tracking-wider uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            /* Logged Out State */
            <div className="space-y-4">
              <div className="text-center space-y-1">
                <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center mx-auto text-cyan-400 mb-2">
                  <Database className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-white">Connect Sovereign Profile</h4>
                <p className="text-xs text-slate-400">
                  Authenticate to persist your Conversational Stream, generated images, and voice transcripts to Firestore across all devices.
                </p>
              </div>

              {errorMsg && (
                <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                <button
                  onClick={handleGoogleLogin}
                  disabled={isLoading}
                  className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs tracking-wider transition-all flex items-center justify-center gap-2.5 shadow-md cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Sign In with Google</span>
                </button>

                <button
                  onClick={handleAnonLogin}
                  disabled={isLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-700 text-slate-300 font-mono text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Continue Anonymously</span>
                </button>
              </div>

              <p className="text-[10px] text-slate-500 font-mono text-center">
                Local-first fallback active: You can continue using JAI without signing in.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
