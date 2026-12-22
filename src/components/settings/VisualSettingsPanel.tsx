import { motion } from 'framer-motion';
import { AI_ACTION_DELAY_RANGE, SHOWDOWN_STEP_RANGE } from '../../constants';
import { useVisualSettingsStore } from '../../stores/visualSettingsStore';

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-medium text-white">{label}</div>
        <p className="text-xs text-text-muted mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${
          checked ? 'bg-primary' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function SliderRow({ label, value, min, max, step, disabled = false, onChange }: SliderRowProps) {
  return (
    <div className={disabled ? 'opacity-40' : ''}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-sm font-medium text-white">{label}</span>
        <span className="text-sm font-bold text-warning">{(value / 1000).toFixed(1)} 秒</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(parseInt(event.target.value))}
        className="w-full h-2 bg-background-dark rounded-lg appearance-none cursor-pointer accent-primary disabled:cursor-not-allowed"
      />
      <div className="flex justify-between text-[10px] text-text-muted mt-1">
        <span>{(min / 1000).toFixed(1)}s</span>
        <span>{(max / 1000).toFixed(1)}s</span>
      </div>
    </div>
  );
}

// 展示节奏设置：仅影响信息呈现方式，不改变牌局规则
export function VisualSettingsPanel() {
  const {
    enableActionTrace,
    enableTimeline,
    aiActionDelay,
    enableShowdownWalkthrough,
    showdownStepDuration,
    enableBoardReveal,
    setSetting,
    resetSettings,
  } = useVisualSettingsStore();

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
      <ToggleRow
        label="出牌动作播报"
        description="在牌桌中央播报每一步动作，并在玩家座位上标记行动序号"
        checked={enableActionTrace}
        onChange={(checked) => setSetting('enableActionTrace', checked)}
      />

      <ToggleRow
        label="出牌时间轴（可回溯）"
        description="侧边面板按阶段记录每一次行动，点击任一步可查看底池与筹码变化"
        checked={enableTimeline}
        onChange={(checked) => setSetting('enableTimeline', checked)}
      />

      <SliderRow
        label="AI 行动间隔"
        value={aiActionDelay}
        min={AI_ACTION_DELAY_RANGE.min}
        max={AI_ACTION_DELAY_RANGE.max}
        step={AI_ACTION_DELAY_RANGE.step}
        onChange={(value) => setSetting('aiActionDelay', value)}
      />

      <ToggleRow
        label="公共牌逐张翻开"
        description="翻牌 / 转牌 / 河牌依次出现，便于看清发牌顺序"
        checked={enableBoardReveal}
        onChange={(checked) => setSetting('enableBoardReveal', checked)}
      />

      <div className="pt-4 border-t border-white/10 space-y-4">
        <ToggleRow
          label="摊牌结果分步推导"
          description="逐个亮牌并解释牌型构成、强弱对比与胜负关键点；关闭后直接展示全部牌"
          checked={enableShowdownWalkthrough}
          onChange={(checked) => setSetting('enableShowdownWalkthrough', checked)}
        />

        <SliderRow
          label="摊牌单步停留"
          value={showdownStepDuration}
          min={SHOWDOWN_STEP_RANGE.min}
          max={SHOWDOWN_STEP_RANGE.max}
          step={SHOWDOWN_STEP_RANGE.step}
          disabled={!enableShowdownWalkthrough}
          onChange={(value) => setSetting('showdownStepDuration', value)}
        />
      </div>

      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
        <p className="text-[11px] text-text-muted leading-relaxed">
          以上设置仅调整展示节奏，不改变发牌、下注与判定规则。
        </p>
        <button
          type="button"
          onClick={resetSettings}
          className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
        >
          恢复默认
        </button>
      </div>
    </motion.div>
  );
}
