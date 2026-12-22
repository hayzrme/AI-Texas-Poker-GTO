import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ActionLogEntry, ActionType, Card, ShowdownResult } from '../../types';
import { ACTION_NAMES } from '../../constants';
import { PokerCard } from '../common/PokerCard';
import { buildShowdownReview } from '../../utils/showdownExplanation';

interface ShowdownExplainerProps {
  results: ShowdownResult[];
  board: Card[];
  actionLog: ActionLogEntry[];
  onClose: () => void;      // 关闭结果页，回到牌桌查看所有牌型
  onNextHand: () => void;   // 跳过演示，直接开始下一局
}

const ACTION_STYLES: Record<ActionType, string> = {
  fold: 'text-red-400 border-red-400/30 bg-red-400/10',
  check: 'text-blue-300 border-blue-400/30 bg-blue-400/10',
  call: 'text-primary border-primary/30 bg-primary/10',
  raise: 'text-warning border-warning/30 bg-warning/10',
  'all-in': 'text-purple-300 border-purple-400/30 bg-purple-400/10',
};

export function ShowdownExplainer({
  results,
  board,
  actionLog,
  onClose,
  onNextHand,
}: ShowdownExplainerProps) {
  const totalPot = results.filter(r => r.isWinner).reduce((sum, r) => sum + r.winAmount, 0);
  const review = useMemo(
    () => buildShowdownReview(results, board, actionLog, totalPot),
    // 同一手摊牌内数据稳定，仅在真正变化时重建
    [results, board, actionLog, totalPot]
  );

  const { streetSteps, outcome } = review;
  const stepCount = streetSteps.length + 1; // 各条街 + 最后一页结果
  // 默认停留在静态结果页，等待玩家主动点击「演示」
  const [mode, setMode] = useState<'summary' | 'walkthrough'>('summary');
  const [stepIndex, setStepIndex] = useState(0);

  const safeIndex = Math.min(stepIndex, stepCount - 1);
  const isResultStep = safeIndex >= streetSteps.length;
  const streetStep = streetSteps[Math.min(safeIndex, streetSteps.length - 1)];
  const canGoPrev = safeIndex > 0;
  const canGoNext = safeIndex < stepCount - 1;

  const seatOrder = [...results].sort((a, b) => a.player.position - b.player.position);
  const stepLabels = [...streetSteps.map(step => step.label), '结果'];

  const startWalkthrough = () => {
    setStepIndex(0);
    setMode('walkthrough');
  };

  const goPrev = () => setStepIndex(index => Math.max(0, index - 1));
  const goNext = () => setStepIndex(index => Math.min(index + 1, stepCount - 1));

  const renderBoard = (cards: Card[]) => (
    <div className="flex gap-2">
      {cards.map((card, index) => (
        <div key={`${card.rank}-${card.suit}-${index}`} className="relative">
          <PokerCard card={card} size="medium" />
          <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-black/80 border border-white/20 text-[9px] flex items-center justify-center text-gray-300">
            {index + 1}
          </span>
        </div>
      ))}
      {cards.length === 0 && (
        <span className="text-sm text-text-muted">本阶段无公共牌</span>
      )}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.94, opacity: 0, y: 24 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', damping: 24, stiffness: 260 }}
        className={`w-full ${mode === 'summary' ? 'max-w-4xl' : 'max-w-5xl'} max-h-[92vh] overflow-y-auto bg-gradient-to-br from-background-dark via-background-darker to-background-dark rounded-2xl border-2 border-primary/40 shadow-2xl`}
      >
        {/* 顶部 */}
        <div className="sticky top-0 z-10 bg-background-dark/95 backdrop-blur-md px-6 py-4 border-b border-white/10">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center text-lg">
                {mode === 'summary' ? '🏆' : '📊'}
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">
                  {mode === 'summary' ? '摊牌结果' : '本手复盘'}
                </h2>
                <p className="text-xs text-text-muted">
                  {mode === 'summary'
                    ? `底池 $${totalPot} · ${outcome.winners.length > 1 ? '平局' : `${outcome.winners[0]?.player.name ?? ''} 获胜`}`
                    : `第 ${safeIndex + 1} / ${stepCount} 步 · ${isResultStep ? '结果' : streetStep.label} · 手动逐步查看`}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              title="关闭并查看牌桌（可点击未摊牌玩家看牌）"
              className="p-2 rounded-lg text-text-muted hover:text-white hover:bg-white/10 transition-colors text-lg leading-none"
            >
              ✕
            </button>
          </div>

          {/* 演示进度（仅展示，不参与切换） */}
          {mode === 'walkthrough' && (
            <div className="mt-3 flex items-center gap-1.5">
              {stepLabels.map((label, index) => (
                <div
                  key={`${label}-${index}`}
                  title={`${index + 1}. ${label}`}
                  className={`h-1.5 flex-1 rounded-full transition-all ${
                    index < safeIndex
                      ? 'bg-primary/70'
                      : index === safeIndex
                        ? 'bg-primary'
                        : 'bg-white/10'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {mode === 'summary' ? (
          <>
            <div className="px-6 py-5 space-y-5">
              {/* 公共牌 */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-text-muted tracking-wider">公共牌</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-text-muted">
                    {board.length} 张
                  </span>
                </div>
                {renderBoard(board)}
              </section>

              {/* 玩家结果 */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {seatOrder.map(result => (
                  <div
                    key={result.player.id}
                    className={`rounded-xl border-2 p-3 ${
                      result.isWinner
                        ? 'border-amber-400/60 bg-amber-400/10 shadow-lg shadow-amber-400/10'
                        : 'border-white/10 bg-background/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{result.player.type === 'human' ? '👤' : '🤖'}</span>
                        <span className="text-sm font-semibold text-white truncate">{result.player.name}</span>
                        {result.isWinner && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30">
                            👑 赢家
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-primary font-semibold">{result.hand.name}</span>
                    </div>

                    <div className="flex gap-1.5">
                      {result.player.cards.map((card, index) => (
                        <div key={`${card.rank}-${card.suit}-${index}`} className="rounded-lg">
                          <PokerCard card={card} size="small" />
                        </div>
                      ))}
                      {result.player.cards.length === 0 && (
                        <span className="text-xs text-text-muted">无底牌</span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className={result.isWinner ? 'text-amber-300 font-bold' : 'text-text-muted'}>
                        {result.isWinner ? `+$${result.winAmount}` : '未获得底池'}
                      </span>
                      <span className="text-text-muted">筹码 ${result.player.chips}</span>
                    </div>
                  </div>
                ))}
              </section>

              {/* 结果说明 */}
              <section className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                <div className="text-xs font-semibold text-warning mb-1">{outcome.decisiveTitle}</div>
                <p className="text-sm leading-relaxed text-text-secondary">{outcome.decisiveDetail}</p>
              </section>

              <p className="text-xs text-text-muted leading-relaxed">
                点击「演示」可依次复盘翻牌前、翻牌圈、转牌圈、河牌圈的下注过程，最后用一页总结胜负；点击右上角 ✕ 关闭后即可查看牌桌，并点击未摊牌玩家的座位查看其底牌。
              </p>
            </div>

            {/* 底部操作：演示 / 下一局游戏 */}
            <div className="sticky bottom-0 bg-background-dark/95 backdrop-blur-md px-6 py-4 border-t border-white/10 flex items-center justify-end gap-3 flex-wrap">
              <button
                onClick={startWalkthrough}
                className="px-6 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-primary to-primary-600 hover:from-primary-600 hover:to-primary-700 shadow-lg shadow-primary/30 transition-all transform hover:scale-[1.03]"
              >
                ▶ 演示
              </button>
              <button
                onClick={onNextHand}
                className="px-6 py-2.5 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 border border-white/15 hover:border-white/30 transition-colors"
              >
                下一局游戏
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="px-6 py-5 space-y-5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={isResultStep ? 'outcome' : streetStep.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-5"
                >
                  {/* 该阶段公共牌 */}
                  <section>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-semibold text-text-muted tracking-wider">
                        {isResultStep ? '最终公共牌' : `${streetStep.label}公共牌`}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-text-muted">
                        {(isResultStep ? board : streetStep.board).length} 张
                      </span>
                    </div>
                    {renderBoard(isResultStep ? board : streetStep.board)}
                  </section>

                  {!isResultStep ? (
                    <>
                      {/* 底池变化 */}
                      <section className="grid grid-cols-3 gap-3">
                        <div className="rounded-lg border border-white/10 bg-background/40 px-3 py-2">
                          <div className="text-[10px] text-text-muted">阶段开始底池</div>
                          <div className="text-sm font-bold text-white">${streetStep.potStart}</div>
                        </div>
                        <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2">
                          <div className="text-[10px] text-text-muted">本阶段投入</div>
                          <div className="text-sm font-bold text-primary">+${streetStep.potEnd - streetStep.potStart}</div>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-background/40 px-3 py-2">
                          <div className="text-[10px] text-text-muted">阶段结束底池</div>
                          <div className="text-sm font-bold text-warning">${streetStep.potEnd}</div>
                        </div>
                      </section>

                      {/* 下注顺序 */}
                      <section>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-text-muted tracking-wider">下注顺序</span>
                          <span className="text-[10px] text-text-muted">{streetStep.actions.length} 次行动</span>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-background/40 divide-y divide-white/5 overflow-hidden">
                          {streetStep.actions.map(entry => {
                            const isAggressive = entry.type === 'raise' || entry.type === 'all-in';
                            return (
                              <div
                                key={entry.seq}
                                className={`flex items-center gap-2 px-3 py-2 ${isAggressive ? 'bg-warning/5' : ''}`}
                              >
                                <span className="w-8 shrink-0 font-mono text-[10px] text-text-muted">
                                  #{entry.seq}
                                </span>
                                <span className="flex-1 min-w-0 text-xs font-medium text-white truncate">
                                  {entry.playerName}
                                </span>
                                <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border font-semibold ${ACTION_STYLES[entry.type]}`}>
                                  {ACTION_NAMES[entry.type]}
                                </span>
                                <span className="w-14 shrink-0 text-right text-xs font-semibold text-warning">
                                  {entry.amount > 0 ? `+$${entry.amount}` : '—'}
                                </span>
                                <span className="w-20 shrink-0 text-right text-[10px] text-text-muted">
                                  底池 ${entry.potAfter}
                                </span>
                              </div>
                            );
                          })}
                          {streetStep.actions.length === 0 && (
                            <div className="px-3 py-4 text-xs text-text-muted">本阶段没有下注行动</div>
                          )}
                        </div>
                      </section>

                      {/* 阶段分析 */}
                      <section className="rounded-xl border border-white/10 bg-background/60 p-4">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-[11px] px-2 py-0.5 rounded-full border font-semibold text-primary border-primary/40 bg-primary/10">
                            {streetStep.label}
                          </span>
                          <h3 className="text-base font-bold text-white">{streetStep.title}</h3>
                        </div>
                        <p className="text-sm leading-relaxed text-text-secondary">{streetStep.insight}</p>
                        {(streetStep.aggressors.length > 0 || streetStep.folded.length > 0) && (
                          <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                            {streetStep.aggressors.length > 0 && (
                              <span className="px-2 py-1 rounded border border-warning/30 bg-warning/10 text-warning">
                                主动方：{streetStep.aggressors.join('、')}
                              </span>
                            )}
                            {streetStep.folded.length > 0 && (
                              <span className="px-2 py-1 rounded border border-red-400/30 bg-red-400/10 text-red-300">
                                弃牌：{streetStep.folded.join('、')}
                              </span>
                            )}
                          </div>
                        )}
                      </section>
                    </>
                  ) : (
                    <>
                      {/* 一页结果：所有牌型 + 胜负 + 底池 */}
                      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {seatOrder.map(result => (
                          <div
                            key={result.player.id}
                            className={`rounded-xl border-2 p-3 ${
                              result.isWinner
                                ? 'border-amber-400/60 bg-amber-400/10'
                                : 'border-white/10 bg-background/40'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-base">{result.player.type === 'human' ? '👤' : '🤖'}</span>
                                <span className="text-sm font-semibold text-white truncate">{result.player.name}</span>
                                {result.isWinner && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30">
                                    👑 赢家
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-primary font-semibold">{result.hand.name}</span>
                            </div>

                            <div className="flex gap-1.5">
                              {result.player.cards.map((card, index) => (
                                <div key={`${card.rank}-${card.suit}-${index}`} className="rounded-lg">
                                  <PokerCard card={card} size="small" />
                                </div>
                              ))}
                              {result.player.cards.length === 0 && (
                                <span className="text-xs text-text-muted">无底牌</span>
                              )}
                            </div>

                            <div className="mt-2 flex items-center justify-between text-xs">
                              <span className={result.isWinner ? 'text-amber-300 font-bold' : 'text-text-muted'}>
                                {result.isWinner ? `+$${result.winAmount}` : '未获得底池'}
                              </span>
                              <span className="text-text-muted">筹码 ${result.player.chips}</span>
                            </div>
                          </div>
                        ))}
                      </section>

                      <section className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-[11px] px-2 py-0.5 rounded-full border font-semibold text-warning border-warning/40 bg-warning/10">
                            结果
                          </span>
                          <h3 className="text-base font-bold text-white">{outcome.decisiveTitle}</h3>
                        </div>
                        <p className="text-sm leading-relaxed text-text-secondary">{outcome.decisiveDetail}</p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                          {results.map(result => (
                            <span
                              key={result.player.id}
                              className={`px-2 py-1 rounded border ${
                                result.isWinner
                                  ? 'border-amber-400/50 bg-amber-400/10 text-amber-200'
                                  : 'border-white/10 bg-background-dark/60 text-text-muted'
                              }`}
                            >
                              {result.player.name}
                              {result.isWinner ? ` +$${result.winAmount}` : ' 未获得底池'}
                            </span>
                          ))}
                          <span className="px-2 py-1 rounded border border-white/10 bg-background-dark/60 text-text-muted">
                            底池总计 ${outcome.totalPot}
                          </span>
                        </div>
                      </section>
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* 底部：仅上一步 / 下一步手动切换 */}
            <div className="sticky bottom-0 bg-background-dark/95 backdrop-blur-md px-6 py-4 border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  onClick={goPrev}
                  disabled={!canGoPrev}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  ← 上一步
                </button>
                <button
                  onClick={goNext}
                  disabled={!canGoNext}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  下一步 →
                </button>
              </div>

              <button
                onClick={onNextHand}
                className="px-6 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-primary to-primary-600 hover:from-primary-600 hover:to-primary-700 shadow-lg shadow-primary/30 transition-all transform hover:scale-[1.03]"
              >
                下一局游戏
              </button>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
