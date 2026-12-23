import { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useGameStore } from '../../stores/gameStore';
import { PokerTable } from './PokerTable';
import { ActionPanel } from './ActionPanel';
import { GTOAssistant } from './GTOAssistant';
import { ActionTimeline } from './ActionTimeline';
import { ShowdownExplainer } from './ShowdownExplainer';
import { VisualSettingsPanel } from '../settings/VisualSettingsPanel';
import { AIEngine } from '../../engine/ai/AIEngine';
import { PlayerAction } from '../../types';
import { useVisualSettingsStore } from '../../stores/visualSettingsStore';

interface GamePageProps {
  onBack?: () => void;
}

export function GamePage({ onBack }: GamePageProps) {
  // 强制刷新标记
  const { gameState, engine, startNewHand, executePlayerAction, isGameStarted: storeGameStarted } = useGameStore();
  const [showGTOAssistant, setShowGTOAssistant] = useState(true);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const [showdownDismissed, setShowdownDismissed] = useState(false);
  const [isHandPaused, setIsHandPaused] = useState(false);
  const [aiThinkingPlayerId, setAiThinkingPlayerId] = useState<string | null>(null);
  const [localGameStarted, setLocalGameStarted] = useState(false);
  const processingRef = useRef(false);
  const gameStateRef = useRef(gameState);
  const executeActionRef = useRef(executePlayerAction);
  const {
    enableActionTrace,
    enableTimeline,
    aiActionDelay,
    enableShowdownWalkthrough,
    enableBoardReveal,
  } = useVisualSettingsStore();

  // 直接从 gameState 获取当前玩家
  const currentPlayer = gameState ? gameState.players[gameState.currentPlayerIndex] : null;

  // 保持 refs 最新
  useEffect(() => {
    gameStateRef.current = gameState;
    executeActionRef.current = executePlayerAction;
  }, [gameState, executePlayerAction]);

  // 初始化游戏逻辑
  useEffect(() => {
    // 如果本地还没标记为开始
    if (!localGameStarted) {
      // 检查当前游戏状态是否有效（是否已经发过牌）
      // 判断依据：是否有手牌
      const hasCards = gameState?.players.some(p => p.cards.length > 0);
      
      // 1. 如果 Store 里已经有游戏在进行，且已经发过牌，直接恢复
      if (storeGameStarted && gameState && hasCards) {
        console.log('[GamePage] Resuming existing game with cards');
        setLocalGameStarted(true);
        return;
      }

      // 2. 否则开始新游戏（即使 storeGameStarted 为 true，如果没有牌也重置）
      console.log('[GamePage] Starting initial hand (no valid active game found)');
      startNewHand();
      setLocalGameStarted(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localGameStarted]); // 只依赖本地状态，确保只执行一次

  // 监听摊牌阶段
  useEffect(() => {
    if (gameState?.phase === 'showdown' && gameState.showdownResults) {
      processingRef.current = false;
      setAiThinkingPlayerId(null);
    }
  }, [gameState?.phase, gameState?.showdownResults]);

  // 新一局开始时重新允许展示摊牌结果页
  useEffect(() => {
    if (gameState?.phase !== 'showdown') {
      setShowdownDismissed(false);
    }
  }, [gameState?.phase]);

  // 处理AI玩家的回合
  useEffect(() => {
    console.log('[GamePage] Effect triggered:', {
      hasGameState: !!gameState,
      hasCurrentPlayer: !!currentPlayer,
      currentPlayerId: currentPlayer?.id,
      currentPlayerName: currentPlayer?.name,
      currentPlayerType: currentPlayer?.type,
      currentPlayerStatus: currentPlayer?.status,
      phase: gameState?.phase,
      currentPlayerIndex: gameState?.currentPlayerIndex,
      processing: processingRef.current
    });

    if (!gameState || !currentPlayer) {
      console.log('[GamePage] Skipping - no gameState or currentPlayer');
      return;
    }
    
    if (gameState.phase === 'showdown') {
      console.log('[GamePage] Skipping - showdown phase');
      return;
    }

    // 检查当前玩家是否可以行动
    const canAct = currentPlayer.status === 'active' || currentPlayer.status === 'waiting';
    
    if (!canAct) {
      console.log('[GamePage] Current player cannot act:', currentPlayer.status);
      processingRef.current = false;
      return;
    }

    if (currentPlayer.type === 'ai' && !processingRef.current) {
      console.log('[GamePage] Starting AI processing for:', currentPlayer.name);
      processingRef.current = true;
      setAiThinkingPlayerId(currentPlayer.id);

      const timer = setTimeout(() => {
        const latestGameState = gameStateRef.current;
        const latestExecuteAction = executeActionRef.current;

        // 再次检查状态
        if (!latestGameState || latestGameState.phase === 'showdown') {
          console.log('[GamePage] AI processing cancelled - showdown or no state');
          processingRef.current = false;
          setAiThinkingPlayerId(null);
          return;
        }

        console.log('[GamePage] Executing AI turn for player:', {
          id: currentPlayer.id,
          name: currentPlayer.name,
          status: currentPlayer.status,
          type: currentPlayer.type
        });

        AIEngine.processAITurns(latestGameState, (playerId, decision) => {
          console.log('[GamePage] AI decision received:', { playerId, decision });

          // 执行 AI 决策
          latestExecuteAction(playerId, {
            type: decision.action,
            amount: decision.amount,
            timestamp: Date.now()
          });

          // 无论成功或失败，都重置处理标志，防止卡住
          // 注意：如果失败，GameEngine 会保持状态不变，下次 Effect 会重新触发
          processingRef.current = false;
          setAiThinkingPlayerId(null);
        });
      }, aiActionDelay);

      return () => {
        clearTimeout(timer);
        // 如果组件卸载或依赖变化导致清理，必须重置处理状态，
        // 否则下一次 effect 执行时会误以为还在处理中
        processingRef.current = false;
        setAiThinkingPlayerId(null);
      };
    } else if (currentPlayer.type === 'human') {
      console.log('[GamePage] Human player turn:', currentPlayer.name);
      processingRef.current = false;
      setAiThinkingPlayerId(null);
    }
  // 只在轮到谁行动/阶段变化时调度 AI；gameState 每次 getState 都是新对象，
  // 放进依赖会让 AI 回合重复调度，因此这里刻意只监听这两个字段
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.currentPlayerIndex, gameState?.phase, aiActionDelay]);

  const humanPlayer = gameState?.players.find(p => p.type === 'human');

  // 调试日志：监控手牌状态（必须放在提前 return 之前，保证每次渲染 Hook 顺序一致）
  const debugPlayerName = humanPlayer?.name;
  const debugPlayerStatus = humanPlayer?.status;
  const debugCardsCount = humanPlayer?.cards.length;
  const debugIsDealer = humanPlayer?.isDealer;
  const debugPhase = gameState?.phase;
  const debugPlayerIndex = gameState?.currentPlayerIndex;

  useEffect(() => {
    if (!debugPlayerName) return;
    console.log('[GamePage] Human player status:', {
      name: debugPlayerName,
      status: debugPlayerStatus,
      cardsCount: debugCardsCount,
      phase: debugPhase,
      isDealer: debugIsDealer
    });
  }, [debugPlayerName, debugPlayerStatus, debugCardsCount, debugPhase, debugIsDealer, debugPlayerIndex]);

  if (!gameState) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background-darker via-background-dark to-background flex items-center justify-center">
        <div className="text-center">
          <div className="text-2xl font-bold mb-4">加载游戏中...</div>
        </div>
      </div>
    );
  }

  const isHumanTurn = currentPlayer?.type === 'human';
  const maxBet = Math.max(...gameState.players.map(p => p.bet), 0);
  // 实时底池 = 已收集底池 + 本轮所有玩家下注
  const potSize = gameState.pots.reduce((sum, pot) => sum + pot.amount, 0)
    + gameState.players.reduce((sum, p) => sum + p.bet, 0);

  const handleAction = (action: string, amount?: number) => {
    if (!humanPlayer || !isHumanTurn) return;

    const playerAction: PlayerAction = {
      type: action as any,
      amount: amount || 0,
      timestamp: Date.now()
    };

    executePlayerAction(humanPlayer.id, playerAction);
  };

  const availableActions = engine?.getAvailableActions(humanPlayer?.id || '') || [];

  // 没有筹码的玩家不参与下一局：人类玩家出局或所有对手出局时，整局暂停
  const opponentsWithChips = gameState.players.filter(p => p.type === 'ai' && p.chips > 0).length;
  const humanHasChips = !!humanPlayer && humanPlayer.chips > 0;
  const cannotStartNextHand = !humanHasChips || opponentsWithChips === 0;

  const handleContinue = () => {
    if (cannotStartNextHand) {
      setIsHandPaused(true);
      return;
    }
    processingRef.current = false; // 重置AI状态
    setAiThinkingPlayerId(null);
    setShowdownDismissed(false);
    startNewHand();
  };

  const showdownResults = gameState.showdownResults;
  const isShowdown = gameState.phase === 'showdown' && !!showdownResults;
  // 关闭摊牌演示时保持原有结算展示；开启时由摊牌结果页面接管
  const showShowdownExplainer =
    isShowdown && enableShowdownWalkthrough && !showdownDismissed && !!showdownResults?.length;
  const latestAction = gameState.actionLog.length > 0
    ? gameState.actionLog[gameState.actionLog.length - 1]
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background-darker via-background-dark to-background">
      {/* 顶部工具栏 */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background-dark/80 backdrop-blur-md border-b border-white/10">
        <div className="container mx-auto px-6 py-3 flex items-center justify-between">
          <button 
            onClick={onBack}
            className="flex items-center gap-2 px-4 py-2 hover:bg-white/10 rounded-lg transition-colors"
          >
            <span>⬅️</span>
            <span>返回大厅</span>
          </button>

          <div className="flex items-center gap-4">
            <div className="text-sm text-text-muted">
              小盲/大盲: <span className="text-warning font-semibold">${gameState.smallBlind}/${gameState.bigBlind}</span>
            </div>
            <button
              onClick={() => setShowQuickSettings(value => !value)}
              className="p-2 hover:bg-white/10 rounded-lg transition-colors text-xl"
              title="展示节奏设置"
            >
              ⚙️
            </button>
          </div>
        </div>
      </header>

      {/* 对局内快捷设置：展示节奏 */}
      <AnimatePresence>
        {showQuickSettings && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="fixed right-4 top-16 z-[70] w-80 max-h-[72vh] overflow-y-auto bg-background-dark/95 backdrop-blur-md border border-white/10 rounded-xl shadow-2xl p-5"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white">展示节奏</h3>
              <button
                onClick={() => setShowQuickSettings(false)}
                className="text-text-muted hover:text-white transition-colors text-sm"
              >
                ✕
              </button>
            </div>
            <VisualSettingsPanel />
          </motion.div>
        )}
      </AnimatePresence>

      {/* 主游戏区域 */}
      <main className="pt-16 pb-32 px-4 flex items-center justify-center min-h-screen">
        <div className="w-full max-w-7xl flex gap-6">
          {/* 扑克桌 */}
          <div className="flex-1">
            <PokerTable
              gameState={gameState}
              latestAction={latestAction}
              enableActionTrace={enableActionTrace}
              enableBoardReveal={enableBoardReveal}
              aiThinkingPlayerId={aiThinkingPlayerId}
            />
          </div>

          {/* GTO助手侧边栏 */}
          <AnimatePresence>
            {showGTOAssistant && humanPlayer && (
              <motion.div
                initial={{ x: 300, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 300, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="w-80"
              >
                <GTOAssistant player={humanPlayer} gameState={gameState} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* 操作面板 */}
      {humanPlayer && isHumanTurn && humanPlayer.status === 'active' && (
        <ActionPanel
          player={humanPlayer}
          availableActions={availableActions}
          minRaise={gameState.minRaise}
          maxBet={maxBet}
          potSize={potSize}
          onAction={handleAction}
        />
      )}

      {/* GTO助手切换按钮 */}
      <button
        onClick={() => setShowGTOAssistant(!showGTOAssistant)}
        className="fixed right-4 top-20 z-40 px-4 py-2 bg-primary hover:bg-primary-600 rounded-lg shadow-lg transition-colors text-sm font-semibold"
      >
        {showGTOAssistant ? '隐藏助手' : '显示助手'}
      </button>

      {/* 出牌时间轴（可回溯每一步行动） */}
      {enableTimeline && <ActionTimeline entries={gameState.actionLog} />}

      {/* 结算后的继续按钮（未开启结果页或已关闭结果页时使用） */}
      {isShowdown && (!enableShowdownWalkthrough || showdownDismissed) && (
        <motion.button
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          transition={{ delay: 1, type: 'spring' }}
          onClick={handleContinue}
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40 px-8 py-4 bg-gradient-to-r from-primary to-primary-600 hover:from-primary-600 hover:to-primary-700 rounded-xl font-bold text-lg shadow-2xl transition-all transform hover:scale-105"
        >
          继续下一局 →
        </motion.button>
      )}

      {/* 摊牌结果页：静态结果 + 按街复盘演示，可关闭查看牌桌 */}
      {showShowdownExplainer && showdownResults && (
        <ShowdownExplainer
          results={showdownResults}
          board={gameState.board}
          actionLog={gameState.actionLog}
          onClose={() => setShowdownDismissed(true)}
          onNextHand={handleContinue}
        />
      )}

      {/* 没有筹码时暂停：人类出局或所有对手出局，等待玩家返回大厅重新开始 */}
      {isHandPaused && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center px-4">
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md bg-background-dark border border-white/10 rounded-2xl p-8 text-center shadow-2xl"
          >
            <div className="text-4xl mb-4">⏸️</div>
            <h2 className="text-xl font-bold mb-2">本局已暂停</h2>
            <p className="text-sm text-text-muted mb-6">
              {humanHasChips
                ? '所有对手都已没有筹码，本局暂停。'
                : '你已经没有筹码，无法继续下一局。'}
            </p>
            <button
              onClick={onBack}
              className="px-6 py-3 bg-primary hover:bg-primary-600 rounded-xl font-semibold transition-colors"
            >
              返回大厅
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
