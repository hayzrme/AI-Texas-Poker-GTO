import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ActionLogEntry, ActionType, GamePhase } from '../../types';
import { ACTION_NAMES, PHASE_NAMES } from '../../constants';

interface ActionTimelineProps {
  entries: ActionLogEntry[];
}

const ACTION_STYLES: Record<ActionType, string> = {
  fold: 'text-red-400 border-red-400/30 bg-red-400/10',
  check: 'text-blue-300 border-blue-400/30 bg-blue-400/10',
  call: 'text-primary border-primary/30 bg-primary/10',
  raise: 'text-warning border-warning/30 bg-warning/10',
  'all-in': 'text-purple-300 border-purple-400/30 bg-purple-400/10',
};

function formatClock(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function ActionTimeline({ entries }: ActionTimelineProps) {
  const [isOpen, setIsOpen] = useState(true);
  // null 表示跟随最新一步；翻看历史步骤时固定在该步骤，不会被新行动打断
  const [pinnedSeq, setPinnedSeq] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const latestSeq = entries.length > 0 ? entries[entries.length - 1].seq : 0;
  const selectedSeq = pinnedSeq ?? latestSeq;
  const isFollowing = pinnedSeq === null;

  // 按阶段分组，保留行动先后顺序
  const groups = useMemo(() => {
    const result: Array<{ phase: GamePhase; items: ActionLogEntry[] }> = [];
    entries.forEach(entry => {
      const last = result[result.length - 1];
      if (last && last.phase === entry.phase) {
        last.items.push(entry);
      } else {
        result.push({ phase: entry.phase, items: [entry] });
      }
    });
    return result;
  }, [entries]);

  // 跟随最新行动时自动滚动到底部；翻看历史时不打扰
  useEffect(() => {
    if (!isOpen || !isFollowing || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [latestSeq, isOpen, isFollowing]);

  // 新一局开始时清空回看状态
  useEffect(() => {
    if (entries.length === 0) setPinnedSeq(null);
  }, [entries.length]);

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed left-4 top-20 z-40 px-3 py-2 rounded-lg bg-background-dark/90 backdrop-blur-md border border-white/15 text-xs font-semibold text-text-muted hover:text-white hover:border-primary/50 transition-colors shadow-lg"
      >
        ⏱ 出牌时间轴 · {entries.length} 步
      </button>
    );
  }

  return (
    <motion.aside
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      className="fixed left-4 top-20 z-40 w-[264px] max-w-[75vw] max-h-[62vh] flex flex-col bg-background-dark/90 backdrop-blur-md border border-white/10 rounded-xl shadow-2xl overflow-hidden"
    >
      <header className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <span className="text-sm">⏱</span>
          <span className="text-xs font-bold text-white">出牌时间轴</span>
          <span className="text-[10px] text-text-muted">{entries.length} 步</span>
        </div>
        <button
          onClick={() => setIsOpen(false)}
          className="px-1.5 py-0.5 rounded text-[11px] text-text-muted hover:text-white hover:bg-white/10 transition-colors"
          title="收起时间轴"
        >
          收起
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-2 py-2 space-y-2">
        {entries.length === 0 && (
          <p className="text-[11px] text-text-muted text-center py-4">本手牌还没有行动记录</p>
        )}

        {groups.map(group => (
          <div key={`${group.phase}-${group.items[0].seq}`}>
            <div className="flex items-center gap-1.5 px-1 mb-1">
              <span className="text-[10px] font-semibold text-primary/80 tracking-wide">
                {PHASE_NAMES[group.phase]}
              </span>
              <span className="flex-1 h-px bg-white/10" />
            </div>

            <div className="space-y-1">
              {group.items.map(entry => {
                const isLatest = entry.seq === latestSeq;
                const isSelected = entry.seq === selectedSeq;
                return (
                  <button
                    key={entry.seq}
                    onClick={() => setPinnedSeq(current => (current === entry.seq ? null : entry.seq))}
                    className={`w-full text-left rounded-lg border px-2 py-1.5 transition-all ${
                      isLatest
                        ? 'border-primary/50 bg-primary/10'
                        : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.07]'
                    } ${isSelected ? 'ring-1 ring-primary/40' : ''}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-6 shrink-0 text-[10px] font-mono text-text-muted">
                        #{entry.seq}
                      </span>
                      <span className="flex-1 text-[11px] text-white truncate">
                        {entry.playerName}
                      </span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${ACTION_STYLES[entry.type]}`}>
                        {ACTION_NAMES[entry.type]}
                      </span>
                      {entry.amount > 0 && (
                        <span className="text-[10px] font-bold text-warning shrink-0">
                          +${entry.amount}
                        </span>
                      )}
                    </div>

                    <AnimatePresence initial={false}>
                      {isSelected && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-1.5 pl-7 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-text-muted">
                            <span>底池 ${entry.potAfter}</span>
                            <span>本轮下注 ${entry.betAfter}</span>
                            <span>剩余筹码 ${entry.chipsAfter}</span>
                            <span>{formatClock(entry.timestamp)}</span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <footer className="px-3 py-1.5 border-t border-white/10 flex items-center justify-between gap-2">
        <span className="text-[10px] text-text-muted">
          {isFollowing ? '点击任一步可查看底池与筹码变化' : `正在回看 #${selectedSeq}`}
        </span>
        {!isFollowing && (
          <button
            onClick={() => setPinnedSeq(null)}
            className="text-[10px] font-semibold text-primary hover:text-primary-600 transition-colors"
          >
            回到最新
          </button>
        )}
      </footer>
    </motion.aside>
  );
}
