import React, { useState } from 'react';
import { AlertTriangle, AlertCircle, ShieldCheck, Check, MessageSquare } from 'lucide-react';
import { ValidationException, ExceptionStatus } from '../types/ctrm';

interface ExceptionQueueProps {
  exceptions: ValidationException[];
  onUpdateStatus: (id: string, newStatus: ExceptionStatus, notes?: string) => void;
}

export const ExceptionQueue: React.FC<ExceptionQueueProps> = ({
  exceptions,
  onUpdateStatus,
}) => {
  const [filterSeverity, setFilterSeverity] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [activeNotesId, setActiveNotesId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  const filtered = exceptions.filter((ex) => {
    const matchSev = filterSeverity === 'ALL' || ex.severity === filterSeverity;
    const matchSt = filterStatus === 'ALL' || ex.status === filterStatus;
    return matchSev && matchSt;
  });

  const handleSaveNotes = (id: string) => {
    onUpdateStatus(id, 'INVESTIGATING', noteText);
    setActiveNotesId(null);
    setNoteText('');
  };

  return (
    <div className="space-y-4">
      {/* Queue Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-400" />
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            CTRM Surveillance &amp; Data Quality Exception Queue
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1 px-3 focus:outline-none focus:border-amber-400"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1 px-3 focus:outline-none focus:border-amber-400"
          >
            <option value="ALL">All Statuses</option>
            <option value="NEW">New</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      {/* Exception Cards / Rows */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded p-8 text-center text-slate-500 text-xs">
            No surveillance exceptions found matching filters.
          </div>
        ) : (
          filtered.map((ex) => (
            <div
              key={ex.id}
              className={`bg-slate-900 border rounded p-4 transition-colors ${
                ex.status === 'RESOLVED'
                  ? 'border-slate-800/60 opacity-60'
                  : ex.severity === 'CRITICAL'
                  ? 'border-rose-900/60 bg-rose-950/10'
                  : ex.severity === 'HIGH'
                  ? 'border-amber-900/50 bg-amber-950/10'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold ${
                        ex.severity === 'CRITICAL'
                          ? 'bg-rose-950 text-rose-400 border border-rose-800'
                          : ex.severity === 'HIGH'
                          ? 'bg-amber-950 text-amber-400 border border-amber-800'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ex.severity}
                    </span>
                    <span className="font-mono text-xs font-semibold text-white">
                      {ex.ruleCode}
                    </span>
                    <span className="text-slate-500 text-xs font-mono">
                      · Entity: <span className="text-slate-300">{ex.entityId}</span> ({ex.entityType})
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 font-sans mt-1">
                    {ex.description}
                  </p>

                  <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5 mt-1">
                    <span className="text-amber-400 font-semibold">Recommended Remediation:</span>
                    <span>{ex.suggestedAction}</span>
                  </div>

                  {ex.resolutionNotes && (
                    <div className="mt-2 text-[11px] text-emerald-400 font-mono bg-emerald-950/30 p-2 rounded border border-emerald-900/40">
                      Audit Note: {ex.resolutionNotes}
                    </div>
                  )}
                </div>

                {/* Workflow Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={ex.status}
                    onChange={(e) => onUpdateStatus(ex.id, e.target.value as ExceptionStatus)}
                    className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1 px-2.5 font-mono focus:outline-none focus:border-amber-400"
                  >
                    <option value="NEW">Status: NEW</option>
                    <option value="INVESTIGATING">Status: INVESTIGATING</option>
                    <option value="RESOLVED">Status: RESOLVED</option>
                    <option value="DISMISSED">Status: DISMISSED</option>
                  </select>

                  <button
                    onClick={() => {
                      setActiveNotesId(activeNotesId === ex.id ? null : ex.id);
                      setNoteText(ex.resolutionNotes || '');
                    }}
                    className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-mono transition-colors flex items-center gap-1"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Note
                  </button>

                  {ex.status !== 'RESOLVED' && (
                    <button
                      onClick={() => onUpdateStatus(ex.id, 'RESOLVED', 'Issue investigated and resolved by desk.')}
                      className="px-2.5 py-1 text-xs bg-emerald-950 hover:bg-emerald-900 text-emerald-400 border border-emerald-800 rounded font-mono transition-colors flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      Resolve
                    </button>
                  )}
                </div>
              </div>

              {/* Note Edit Dropdown */}
              {activeNotesId === ex.id && (
                <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Enter middle office surveillance note..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded px-3 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono"
                  />
                  <button
                    onClick={() => handleSaveNotes(ex.id)}
                    className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold rounded font-mono"
                  >
                    Save Note
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
