import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, ShowdownResult } from '../../types';
import { PokerCard } from '../common/PokerCard';
import {
  buildShowdownExplanation,
  compareHandStrength,
  formatCard,
  HAND_RANK_LADDER,
  ShowdownStepKind,
  CardHighlight,
} from '../../utils/showdownExplanation';

interface ShowdownExplainerProps {
  results: ShowdownResult[];
  board: Card[];
  onNextHand: () => void;
}

const STEP_LABELS: Record<ShowdownStepKind, string> = {
  intro: '概览',
  reveal: '亮牌',
  construct: '牌型构成',
  compare: '强弱排序',
  decisive: '胜负关键',
  payout: '底池分配',
};

const KIND_ACCENT: Record<ShowdownStepKind, string> = {
  intro: 'text-info border-info/40 bg-info/10',
  reveal: 'text-primary border-primary/40 bg-primary/10',
  construct: 'text-primary border-primary/40 bg-primary/10',
  compare: 'text-warning border-warning/40 bg-warning/10',
  decisive: 'text-warning border-warning/40 bg-warning/10',
  payout: 'text-amber-300 border-amber-400/40 bg-amber-400/10',
};

function cardMatches(target: Card, card: Card) {
  return target.rank === card.rank && target.suit === card.suit;
}

export function ShowdownExplainer({ results, board, onNextHand }: ShowdownExplainerProps) {
  const totalPot = results.filter(r => r.isWinner).reduce((sum, r) => sum + r.winAmount, 0);
  const explanation = useMemo(
    () => buildShowdownExplanation(results, board, totalPot),
    // results/board 在同一手摊牌内保持稳定，这里只在数据真正变化时重建
    [results, board, totalPot]
  );

  const steps = explanation.steps;
  // 默认停留在静态结果页，等待玩家主动点击「演示」
  const [mode, setMode] = useState<'summary' | 'walkthrough'>('summary');
  const [stepIndex, setStepIndex] = useState(0);

  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLastStep = stepIndex >= steps.length - 1;
  const best = explanation.ranked[0];
  const runnerUp = explanation.ranked.find(
    item => compareHandStrength(item.hand, best.hand) < 0
  );
  const winners = results.filter(result => result.isWinner);
  const seatOrder = [...results].sort((a, b) => a.player.position - b.player.position);

  const goPrev = () => setStepIndex(index => Math.max(0, index - 1));
  const goNext = () => setStepIndex(index => Math.min(index + 1, steps.length - 1));
  const startWalkthrough = () => {
    setStepIndex(0);
    setMode('walkthrough');
  };

  const renderHighlightInfo = (highlight: CardHighlight) => (
    <div className="text-xs text-text-muted mt-1">
      底牌贡献 {highlight.hole.map(formatCard).join(' ') || '无'}
      <span className="mx-1.5 text-white/20">|</span>
      公共牌贡献 {highlight.board.map(formatCard).join(' ') || '无'}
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
                {mode === 'summary' ? '🏆' : '🧮'}
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">
                  {mode === 'summary' ? '摊牌结果' : '摊牌结果推导'}
                </h2>
                <p className="text-xs text-text-muted">
                  {mode === 'summary'
                    ? `底池 $${totalPot} · ${winners.length > 1 ? '平局' : `${winners[0]?.player.name ?? ''} 获胜`}`
                    : `第 ${stepIndex + 1} / ${steps.length} 步 · 手动逐步查看`}
                </p>
              </div>
            </div>
          </div>

          {/* 演示进度（仅展示，不参与切换） */}
          {mode === 'walkthrough' && (
            <div className="mt-3 flex items-center gap-1.5">
              {steps.map((item, index) => (
                <div
                  key={item.id}
                  title={`${index + 1}. ${item.title}`}
                  className={`h-1.5 flex-1 rounded-full transition-all ${
                    index < stepIndex
                      ? 'bg-primary/70'
                      : index === stepIndex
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
                <div className="flex gap-2">
                  {board.map((card, index) => (
                    <div key={`${card.rank}-${card.suit}-${index}`} className="relative">
                      <PokerCard card={card} size="medium" />
                      <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-black/80 border border-white/20 text-[9px] flex items-center justify-center text-gray-300">
                        {index + 1}
                      </span>
                    </div>
                  ))}
                  {board.length === 0 && (
                    <span className="text-sm text-text-muted">本局无公共牌（对手已全部弃牌）</span>
                  )}
                </div>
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

              <p className="text-xs text-text-muted leading-relaxed">
                点击「演示」可逐步查看底牌亮出、最佳五张牌构成、牌型强弱对比与胜负关键点的完整推导过程。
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
              {/* 公共牌 */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold text-text-muted tracking-wider">公共牌</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-text-muted">
                    {board.length} 张
                  </span>
                </div>
                <div className="flex gap-2">
                  {board.map((card, index) => {
                    const highlighted = step.highlight?.board.some(item => cardMatches(item, card));
                    return (
                      <div
                        key={`${card.rank}-${card.suit}-${index}`}
                        className={`relative rounded-lg transition-all ${highlighted ? 'ring-2 ring-warning shadow-lg shadow-warning/30 -translate-y-1' : ''}`}
                      >
                        <PokerCard card={card} size="medium" />
                        <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-black/80 border border-white/20 text-[9px] flex items-center justify-center text-gray-300">
                          {index + 1}
                        </span>
                      </div>
                    );
                  })}
                  {board.length === 0 && <span className="text-sm text-text-muted">本局无公共牌</span>}
                </div>
              </section>

              {/* 玩家底牌与牌型 */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {seatOrder.map(result => {
                  const revealed = step.revealedPlayerIds.includes(result.player.id);
                  const isFocus = step.playerId === result.player.id;
                  const highlight = isFocus ? step.highlight : undefined;
                  const isWinner = result.isWinner;

                  return (
                    <div
                      key={result.player.id}
                      className={`rounded-xl border-2 p-3 transition-all ${
                        isFocus
                          ? 'border-primary bg-primary/10 shadow-lg shadow-primary/20'
                          : revealed
                            ? 'border-white/10 bg-background/40'
                            : 'border-white/5 bg-background-dark/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base">{result.player.type === 'human' ? '👤' : '🤖'}</span>
                          <span className="text-sm font-semibold text-white truncate">{result.player.name}</span>
                          {revealed && isWinner && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30">
                              👑 赢家
                            </span>
                          )}
                        </div>
                        <span className={`text-[11px] ${revealed ? 'text-primary' : 'text-text-muted'}`}>
                          {revealed ? result.hand.name : '待亮牌'}
                        </span>
                      </div>

                      <div className="flex gap-1.5">
                        {result.player.cards.map((card, index) => {
                          const highlighted = highlight?.hole.some(item => cardMatches(item, card));
                          return (
                            <div
                              key={`${card.rank}-${card.suit}-${index}`}
                              className={`rounded-lg transition-all ${highlighted ? 'ring-2 ring-warning -translate-y-1' : ''}`}
                            >
                              <PokerCard card={card} faceDown={!revealed} size="small" />
                            </div>
                          );
                        })}
                        {result.player.cards.length === 0 && (
                          <span className="text-xs text-text-muted">无底牌</span>
                        )}
                      </div>

                      {revealed && highlight && renderHighlightInfo(highlight)}
                    </div>
                  );
                })}
              </section>

              {/* 当前步骤说明 */}
              <AnimatePresence mode="wait">
                <motion.section
                  key={step.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                  className="rounded-xl border border-white/10 bg-background/60 p-4"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${KIND_ACCENT[step.kind]}`}>
                      {STEP_LABELS[step.kind]}
                    </span>
                    <h3 className="text-base font-bold text-white">{step.title}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-text-secondary">{step.detail}</p>

                  {/* 强弱排序可视化 */}
                  {step.kind === 'compare' && (
                    <div className="mt-3 space-y-2">
                      {explanation.ranked.map((item, index) => (
                        <div key={item.player.id} className="flex items-center gap-3">
                          <span className="w-5 text-xs text-text-muted text-right">{index + 1}</span>
                          <span className="w-20 text-xs text-white truncate">{item.player.name}</span>
                          <div className="flex-1 h-4 rounded bg-white/5 overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${((item.hand.rank + 1) / HAND_RANK_LADDER.length) * 100}%` }}
                              transition={{ duration: 0.5, delay: index * 0.06 }}
                              className={`h-full rounded ${index === 0 ? 'bg-gradient-to-r from-amber-400 to-primary' : 'bg-primary/40'}`}
                            />
                          </div>
                          <span className="w-16 text-xs text-text-muted text-right">{item.hand.name}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 胜负关键点对比 */}
                  {step.kind === 'decisive' && best && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-lg border border-primary/40 bg-primary/10 p-3">
                        <div className="text-xs text-primary font-semibold mb-1">胜出方</div>
                        <div className="text-sm text-white font-semibold">{best.player.name}</div>
                        <div className="text-xs text-text-muted mt-1">
                          {best.hand.name} · 第 {best.hand.rank + 1} 级 · {best.hand.cards.map(formatCard).join(' ')}
                        </div>
                      </div>
                      {runnerUp && (
                        <div className="rounded-lg border border-white/10 bg-background-dark/60 p-3">
                          <div className="text-xs text-text-muted font-semibold mb-1">对比方</div>
                          <div className="text-sm text-white font-semibold">{runnerUp.player.name}</div>
                          <div className="text-xs text-text-muted mt-1">
                            {runnerUp.hand.name} · 第 {runnerUp.hand.rank + 1} 级 · {runnerUp.hand.cards.map(formatCard).join(' ')}
                          </div>
                        </div>
                      )}
                      <div className="sm:col-span-2 text-[11px] text-text-muted leading-relaxed">
                        牌型梯度（弱 → 强）：{HAND_RANK_LADDER.join(' < ')}
                      </div>
                    </div>
                  )}

                  {/* 底池分配 */}
                  {step.kind === 'payout' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {results.map(result => (
                        <div
                          key={result.player.id}
                          className={`px-3 py-2 rounded-lg border text-xs ${
                            result.isWinner
                              ? 'border-amber-400/50 bg-amber-400/10 text-amber-200'
                              : 'border-white/10 bg-background-dark/60 text-text-muted'
                          }`}
                        >
                          <div className="font-semibold">{result.player.name}</div>
                          <div className="mt-0.5">
                            {result.isWinner ? `+$${result.winAmount}` : '未获得底池'}
                            <span className="mx-1 text-white/20">|</span>
                            筹码 ${result.player.chips}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.section>
              </AnimatePresence>
            </div>

            {/* 底部：仅上一步 / 下一步手动切换 */}
            <div className="sticky bottom-0 bg-background-dark/95 backdrop-blur-md px-6 py-4 border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  onClick={goPrev}
                  disabled={stepIndex === 0}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  ← 上一步
                </button>
                <button
                  onClick={goNext}
                  disabled={isLastStep}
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
