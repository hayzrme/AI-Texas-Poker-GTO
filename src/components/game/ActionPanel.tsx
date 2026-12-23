import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ActionType, Player } from '../../types';
import { ACTION_NAMES, RAISE_AMOUNT_STEP } from '../../constants';

interface ActionPanelProps {
  player: Player;
  availableActions: ActionType[];
  minRaise: number;
  maxBet: number;
  potSize: number;
  onAction: (action: ActionType, amount?: number) => void;
}

// 加注区间：最小加注向上取整到 10 的倍数，最大不超过剩余筹码（取 10 的倍数）
function getRaiseBounds(minTotal: number, chips: number) {
  const lower = Math.min(
    Math.ceil(minTotal / RAISE_AMOUNT_STEP) * RAISE_AMOUNT_STEP,
    chips
  );
  const upper = Math.max(
    Math.floor(chips / RAISE_AMOUNT_STEP) * RAISE_AMOUNT_STEP,
    lower
  );
  return { lower, upper };
}

// 收敛加注额到合法区间，并且只允许 10 的倍数
function clampRaiseAmount(value: number, lower: number, upper: number) {
  const stepped = Math.round(value / RAISE_AMOUNT_STEP) * RAISE_AMOUNT_STEP;
  return Math.min(Math.max(stepped, lower), upper);
}

export function ActionPanel({ player, availableActions, minRaise, maxBet, potSize, onAction }: ActionPanelProps) {
  const callAmount = Math.max(maxBet - player.bet, 0);
  // minRaise 是最小加注增量，先跟注再抬高一个增量，才算一次合法加注
  const { lower: minRaiseAmount, upper: maxRaiseAmount } = getRaiseBounds(
    callAmount + minRaise,
    player.chips
  );

  // 输入框保留玩家正在输入的内容，真正提交时再收敛为 10 的倍数
  const [raiseInput, setRaiseInput] = useState(() => String(minRaiseAmount));
  const [showRaiseSlider, setShowRaiseSlider] = useState(false);

  const parsedRaise = Number(raiseInput);
  const raiseAmount = raiseInput.trim() !== '' && Number.isFinite(parsedRaise)
    ? clampRaiseAmount(parsedRaise, minRaiseAmount, maxRaiseAmount)
    : minRaiseAmount;

  // 最小加注额或筹码变化（例如翻牌前后、上一轮下注后）时，把当前金额收敛回合法区间
  useEffect(() => {
    setRaiseInput(prev => {
      const parsed = Number(prev);
      if (prev.trim() === '' || !Number.isFinite(parsed)) return String(minRaiseAmount);
      return String(clampRaiseAmount(parsed, minRaiseAmount, maxRaiseAmount));
    });
  }, [minRaiseAmount, maxRaiseAmount]);

  // 底池加注金额 = 跟注额 + 跟注后的底池（半池则取其中一半）
  const potAfterCall = potSize + callAmount;
  const quickAmounts = useMemo(() => [
    { label: '最小', value: minRaiseAmount },
    { label: '1/2池', value: clampRaiseAmount(callAmount + potAfterCall / 2, minRaiseAmount, maxRaiseAmount) },
    { label: '满池', value: clampRaiseAmount(callAmount + potAfterCall, minRaiseAmount, maxRaiseAmount) },
  ], [minRaiseAmount, maxRaiseAmount, callAmount, potAfterCall]);

  const handleAction = (action: ActionType) => {
    if (action === 'raise') {
      setRaiseInput(String(raiseAmount));
      setShowRaiseSlider(true);
    } else {
      onAction(action, action === 'call' ? callAmount : 0);
    }
  };

  const handleRaise = () => {
    onAction('raise', raiseAmount);
    setShowRaiseSlider(false);
  };

  const adjustRaise = (delta: number) => {
    setRaiseInput(String(clampRaiseAmount(raiseAmount + delta, minRaiseAmount, maxRaiseAmount)));
  };

  const commitRaiseInput = () => {
    setRaiseInput(String(raiseAmount));
  };

  const canCheck = player.bet === maxBet;

  const buttonVariants = {
    hover: { scale: 1.05, y: -2 },
    tap: { scale: 0.95 }
  };

  const getActionButton = (action: ActionType) => {
    const baseClass = "px-6 py-3 rounded-lg font-semibold text-sm transition-all shadow-lg";
    
    switch (action) {
      case 'fold':
        return (
          <motion.button
            variants={buttonVariants}
            whileHover="hover"
            whileTap="tap"
            onClick={() => handleAction('fold')}
            className={`${baseClass} bg-gradient-to-r from-error to-red-600 hover:shadow-error/50`}
          >
            {ACTION_NAMES.fold}
          </motion.button>
        );
      
      case 'check':
        return canCheck && (
          <motion.button
            variants={buttonVariants}
            whileHover="hover"
            whileTap="tap"
            onClick={() => handleAction('check')}
            className={`${baseClass} bg-gradient-to-r from-blue-500 to-blue-600 hover:shadow-blue-500/50`}
          >
            {ACTION_NAMES.check}
          </motion.button>
        );
      
      case 'call':
        return !canCheck && (
          <motion.button
            variants={buttonVariants}
            whileHover="hover"
            whileTap="tap"
            onClick={() => handleAction('call')}
            className={`${baseClass} bg-gradient-to-r from-primary to-primary-600 hover:shadow-primary/50`}
          >
            {ACTION_NAMES.call} ${callAmount}
          </motion.button>
        );
      
      case 'raise':
        return (
          <motion.button
            variants={buttonVariants}
            whileHover="hover"
            whileTap="tap"
            onClick={() => handleAction('raise')}
            className={`${baseClass} bg-gradient-to-r from-warning to-amber-600 hover:shadow-warning/50`}
          >
            {ACTION_NAMES.raise}
          </motion.button>
        );
      
      case 'all-in':
        return (
          <motion.button
            variants={buttonVariants}
            whileHover="hover"
            whileTap="tap"
            onClick={() => handleAction('all-in')}
            className={`${baseClass} bg-gradient-to-r from-purple-500 to-purple-600 hover:shadow-purple-500/50 border-2 border-purple-400`}
          >
            {ACTION_NAMES['all-in']} ${player.chips}
          </motion.button>
        );
      
      default:
        return null;
    }
  };

  return (
    <motion.div
      className="fixed bottom-0 left-0 right-0 bg-gradient-to-t from-background-dark via-background-dark/95 to-transparent backdrop-blur-md border-t border-white/10 p-6"
      initial={{ y: 100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <div className="container mx-auto max-w-4xl">
        {!showRaiseSlider ? (
          <div className="flex items-center justify-center gap-4">
            {availableActions.map(action => (
              <div key={action}>
                {getActionButton(action)}
              </div>
            ))}
          </div>
        ) : (
          <motion.div
            className="space-y-4"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            {/* 加注金额：加减控制 + 直接输入（10 的倍数） */}
            <div className="bg-background rounded-lg p-4 border border-white/10">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm text-text-muted">加注金额（10 的倍数）</span>
                <span className="text-2xl font-bold text-warning">${raiseAmount}</span>
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => adjustRaise(-RAISE_AMOUNT_STEP)}
                  disabled={raiseAmount <= minRaiseAmount}
                  aria-label="减少加注金额"
                  className="w-12 h-12 rounded-lg bg-background-dark border border-white/10 text-xl font-bold text-white hover:border-warning/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  −
                </button>

                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-warning font-bold">$</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={minRaiseAmount}
                    max={maxRaiseAmount}
                    step={RAISE_AMOUNT_STEP}
                    value={raiseInput}
                    onChange={(e) => setRaiseInput(e.target.value)}
                    onBlur={commitRaiseInput}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitRaiseInput();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-40 pl-7 pr-3 py-3 rounded-lg bg-background-dark border border-white/10 text-center text-lg font-bold text-white focus:outline-none focus:border-warning"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => adjustRaise(RAISE_AMOUNT_STEP)}
                  disabled={raiseAmount >= maxRaiseAmount}
                  aria-label="增加加注金额"
                  className="w-12 h-12 rounded-lg bg-background-dark border border-white/10 text-xl font-bold text-white hover:border-warning/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  +
                </button>
              </div>

              <div className="flex justify-between mt-2 text-xs text-text-muted">
                <span>最小: ${minRaiseAmount}</span>
                <span>最大: ${maxRaiseAmount}</span>
              </div>

              {/* 快捷金额按钮 */}
              <div className="flex gap-2 mt-4">
                {quickAmounts.map(({ label, value }) => (
                  <button
                    type="button"
                    key={label}
                    onClick={() => setRaiseInput(String(value))}
                    aria-pressed={raiseAmount === value}
                    className={`flex-1 px-2 py-2 rounded border text-xs transition-colors ${
                      raiseAmount === value
                        ? 'bg-warning/20 border-warning text-warning font-semibold'
                        : 'bg-background-dark hover:bg-background border-white/10 hover:border-warning/50'
                    }`}
                  >
                    <span className="block">{label}</span>
                    <span className="block text-[10px] opacity-80">${value}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setShowRaiseSlider(false);
                    onAction('all-in', 0);
                  }}
                  className="flex-1 px-2 py-2 rounded border border-purple-400/40 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 transition-colors text-xs font-semibold"
                >
                  <span className="block">All-in</span>
                  <span className="block text-[10px] opacity-80">${player.chips}</span>
                </button>
              </div>
            </div>

            {/* 确认/取消按钮 */}
            <div className="flex gap-4">
              <motion.button
                variants={buttonVariants}
                whileHover="hover"
                whileTap="tap"
                onClick={() => setShowRaiseSlider(false)}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-gray-600 to-gray-700 rounded-lg font-semibold text-sm shadow-lg"
              >
                取消
              </motion.button>
              <motion.button
                variants={buttonVariants}
                whileHover="hover"
                whileTap="tap"
                onClick={handleRaise}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-warning to-amber-600 rounded-lg font-semibold text-sm shadow-lg hover:shadow-warning/50"
              >
                确认加注 ${raiseAmount}
              </motion.button>
            </div>
          </motion.div>
        )}

        {/* 玩家信息 */}
        <div className="mt-4 flex items-center justify-center gap-6 text-sm text-text-muted">
          <div>筹码: <span className="text-warning font-semibold">${player.chips}</span></div>
          <div>当前下注: <span className="text-primary font-semibold">${player.bet}</span></div>
        </div>
      </div>
    </motion.div>
  );
}
