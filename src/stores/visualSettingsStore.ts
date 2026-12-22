import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// 观战展示相关配置：只影响信息呈现节奏，不影响任何规则
export interface VisualSettings {
  enableActionTrace: boolean;      // 动作播报 + 时序标记
  enableTimeline: boolean;         // 出牌时间轴（可回溯）
  aiActionDelay: number;           // AI 行动间隔（毫秒）
  enableShowdownWalkthrough: boolean; // 摊牌结果分步推导
  showdownStepDuration: number;    // 摊牌每步停留（毫秒）
  enableBoardReveal: boolean;      // 公共牌逐张翻开动画
}

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  enableActionTrace: true,
  enableTimeline: true,
  aiActionDelay: 1000,
  enableShowdownWalkthrough: true,
  showdownStepDuration: 2000,
  enableBoardReveal: true,
};

interface VisualSettingsStore extends VisualSettings {
  setSetting: <K extends keyof VisualSettings>(key: K, value: VisualSettings[K]) => void;
  resetSettings: () => void;
}

export const useVisualSettingsStore = create<VisualSettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_VISUAL_SETTINGS,
      setSetting: (key, value) => set({ [key]: value } as Partial<VisualSettingsStore>),
      resetSettings: () => set({ ...DEFAULT_VISUAL_SETTINGS }),
    }),
    { name: 'poker-visual-settings' }
  )
);
