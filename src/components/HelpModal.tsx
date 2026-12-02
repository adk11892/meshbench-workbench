import React, { useEffect } from 'react';
import { X, BookOpen, Activity, CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';
import { HELP_TOPICS, HelpSectionId, translateLiveReading } from '../data/fieldGuide';
import { BoardProfile, TelemetrySnapshot } from '../types/mesh';

interface HelpModalProps {
  isOpen: boolean;
  activeSection: HelpSectionId;
  onSelectSection: (section: HelpSectionId) => void;
  onClose: () => void;
  telemetry: TelemetrySnapshot;
  profile: BoardProfile;
}

export const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  activeSection,
  onSelectSection,
  onClose,
  telemetry,
  profile
}) => {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const translation = translateLiveReading(telemetry, profile);
  const currentTopic = HELP_TOPICS.find((t) => t.id === activeSection) ?? HELP_TOPICS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="panel-card w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl overflow-hidden border-cyan-500/40">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">MeshBench Field Guide & Live Reading Translator</h2>
              <p className="text-xs text-slate-400">
                Plain-English diagnostics for {profile.fullName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title="Close Field Guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Reading Translator Banner */}
        <div
          className={`px-6 py-4 border-b ${
            translation.statusLevel === 'optimal'
              ? 'bg-emerald-950/30 border-emerald-500/30'
              : translation.statusLevel === 'caution'
              ? 'bg-amber-950/30 border-amber-500/30'
              : 'bg-rose-950/30 border-rose-500/30'
          }`}
        >
          <div className="flex items-center gap-2 mb-1.5">
            {translation.statusLevel === 'optimal' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  translation.statusLevel === 'caution' ? 'text-amber-400' : 'text-rose-400'
                }`}
              />
            )}
            <span className="text-xs font-mono-num uppercase tracking-wider text-slate-400">
              Live Reading Translator
            </span>
            <span className="text-xs font-semibold text-white">— {translation.headline}</span>
          </div>
          <ul className="space-y-1 pl-6 text-xs text-slate-300 list-disc">
            {translation.details.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 px-6 py-3 bg-slate-900/70 border-b border-slate-800">
          {HELP_TOPICS.map((topic) => {
            const active = topic.id === activeSection;
            return (
              <button
                key={topic.id}
                onClick={() => onSelectSection(topic.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                {topic.title}
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">{currentTopic.title}</h3>
              <p className="text-xs text-slate-400">{currentTopic.subtitle}</p>
            </div>
            <span className="text-[11px] font-mono-num px-2.5 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700">
              MCU: {profile.mcu} • {profile.radio}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {currentTopic.items.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-cyan-500/30 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      {item.term}
                    </span>
                    <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/30">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed mb-3">{item.plainEnglish}</p>
                </div>
                <div className="pt-2 border-t border-slate-800/80 flex items-center gap-1.5 text-[11px] font-mono-num text-emerald-400">
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.targetRange}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>Tip: Click any (?) icon on a dashboard card to jump straight to its guide.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition-colors"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
