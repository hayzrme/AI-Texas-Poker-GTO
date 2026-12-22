# CLAUDE.md

> 面向 AI 编码助手的项目指南。修改代码前请通读第 6、7、8 节。

## 1. 项目速览

德州扑克 GTO 训练器：纯前端单页应用（SPA），无后端、无网络请求、无测试。

- 一名人类玩家（`player-0`）+ 2~9 名 AI 同桌，完整跑通 翻前 → 翻牌 → 转牌 → 河牌 → 摊牌。
- 核心卖点有三个模块：游戏引擎（规则/状态机）、AI 决策引擎（启发式 + 翻前范围表）、GTO 求解器（EV/频率建议）。
- 所有历史与统计写入浏览器 IndexedDB，可导出 JSON。
- 全部界面文案与代码注释使用中文；README 为中英双语。

## 2. 常用命令

```bash
npm install        # 安装依赖（Node 18+）
npm run dev        # Vite 开发服务器，监听 0.0.0.0
npm run build      # tsc -b 类型检查 + vite build，产物在 dist/
npm run preview    # 预览生产构建
npm run lint       # ESLint 9（flat config）
```

没有 `test` 脚本，也没有单元测试。改动逻辑后需要手动在浏览器验证（`npm run dev` 后打几局，观察控制台日志与摊牌结算）。

## 3. 技术栈

| 关注点      | 选型                                                             |
| ----------- | ---------------------------------------------------------------- |
| 框架 / 语言 | React 18（函数组件 + Hooks）、TypeScript 5.6（`strict: true`） |
| 构建        | Vite 5 + `@vitejs/plugin-react`                                |
| 状态        | Zustand 5（单 store，无中间件、无持久化插件）                    |
| 样式        | Tailwind CSS 3.4（自定义色板，见 7.1）                           |
| 动画        | Framer Motion 11                                                 |
| 持久化      | Dexie 4（IndexedDB，库名 `TexasHoldemGTO`）                    |
| 图表        | Recharts 2                                                       |
| 图标        | lucide-react / react-icons 已安装但当前代码主要用 emoji          |

## 4. 架构总览

单向依赖，禁止反向引用（例如 `engine/` 不得 import `components/`）：

```
components/ (UI)
    ↓ 读取状态 / 派发动作
stores/gameStore.ts  ──持有──▶  engine/game-logic/GameEngine（有状态类实例）
    ↓ 写库                          ↑ 调用
services/ (database, statsService)  │
                                    ├─ engine/ai/AIEngine + PreflopRanges
                                    ├─ engine/gto/GTOSolver
                                    └─ utils/ (deck, handEvaluator)

types/     被全层引用（唯一的事实来源）
constants/ 被全层引用的常量与调参表
```

关键点：**游戏状态不是纯函数式 reducer**。`GameEngine` 是一个持有可变 `GameState` 的类实例，被直接塞进 Zustand store；对外通过 `getState()`（深拷贝）与 `getCurrentPlayer()` 读取。`GTOSolver` / `AIEngine` / `StatsService` / `PreflopRanges` 都是纯静态类，无实例状态。

## 5. 目录与职责

```
src/
├── main.tsx                  # React 18 createRoot + StrictMode
├── App.tsx                   # 手写页面路由（useState<Page>），无 react-router；含首页
├── index.css                 # Tailwind 指令 + 全局重置
├── components/
│   ├── common/
│   │   ├── PokerCard.tsx     # 单张牌渲染（faceDown / small|medium|large）
│   │   └── PlayerSeat.tsx    # 座位上玩家卡片：筹码、下注、D/SB/BB 徽标、AI 风格标签
│   ├── game/
│   │   ├── GamePage.tsx      # 游戏页；初始化手牌、驱动 AI 回合、摊牌后继续
│   │   ├── PokerTable.tsx    # 椭圆座位布局 + 公共牌 + 底池/结算浮层
│   │   ├── ActionPanel.tsx   # 底部操作条，加注滑块与快捷额度
│   │   ├── GTOAssistant.tsx  # 右侧策略栏，直接调用 GTOSolver 渲染建议
│   │   └── ShowdownModal.tsx # 摊牌弹窗（当前未被引用，见 8.2）
│   ├── analysis/
│   │   ├── AnalysisPage.tsx  # 历史 / 统计 两个 Tab，从 IndexedDB 读数据
│   │   ├── HandHistoryList.tsx
│   │   └── StatsOverview.tsx # VPIP/PFR/AF 图表与建议
│   └── settings/SettingsPage.tsx  # 人数、筹码、盲注、AI 难度；导出/清空数据
├── engine/
│   ├── game-logic/GameEngine.ts   # 状态机：发牌、下注轮、阶段推进、摊牌、分池
│   ├── ai/AIEngine.ts             # AI 决策：翻前查表，翻后启发式，难度扰动
│   ├── ai/PreflopRanges.ts        # 手牌分级 + 位置化开局/面对加注策略表
│   └── gto/GTOSolver.ts           # 混合策略频率 + EV + 中文推理文案
├── stores/gameStore.ts       # 唯一的全局 store
├── services/
│   ├── database.ts           # Dexie schema + games/stats 两张表 CRUD
│   └── statsService.ts       # 由 HandHistory 增量累计 VPIP/PFR/AF/胜率
├── types/
│   ├── index.ts              # Card/Player/GameState/... 核心类型
│   └── aiStyle.ts            # 四种性格 TAG/LAG/TAP/LAP 配置与随机分配
├── utils/
│   ├── deck.ts               # 建牌、Fisher-Yates 洗牌、发牌
│   └── handEvaluator.ts      # 5 张取最优组合、牌型编码、听牌检测
└── constants/index.ts        # 花色/点数、DEFAULT_CONFIG、难度参数、文案映射
```

## 6. 核心机制

### 6.1 GameEngine（`src/engine/game-logic/GameEngine.ts`）

状态机，单一 `private state: GameState`，外部只读拷贝。

- `initializeGame(config)`：生成玩家（index 0 为人类，其余随机分配 AI 风格），初始 dealer=0、SB=1、BB=2、首个行动者=3（均取模）。
- `startNewHand()`：重置玩家/行动记录/加注计数 → 庄位移到下一家 → 发两张底牌 → 收盲注 → `phase='preflop'`。
- `executeAction(playerId, action)`：**强校验轮次**（非当前玩家直接返回 `false`），记录到 `currentHandActions`，置 `hasActed=true`，按动作结算后调用 `moveToNextPlayer()`。
  - `raise`：受 `MAX_RAISES_PER_ROUND = 4` 限制（超出自动降级为 call）；加注后把其他 active/waiting 玩家的 `hasActed` 重置为 false。
  - `all-in`：若金额超过当前最大下注，同样重置他人 `hasActed`。
- `moveToNextPlayer()`：四种提前收敛——剩 1 人 → 直接摊牌；无人可行动且本轮完成 → 推进阶段；剩余玩家全部 all-in → 连续推进到摊牌；本轮完成 → 推进阶段。
- `isRoundComplete()`：所有 active 玩家 `bet === maxBet` **且** `hasActed === true`。
- `advancePhase()`：先 `collectPot()`（把当前轮所有 `bet` 累加进 `pots[0]`）→ 重置 `bet/hasActed` → 发牌推进 → 把行动权交回庄家后第一位活跃玩家。
- `showdown()`：`evaluateHand` 评估 7 张取最优 → `compareHands` 排序 → 平分底池（`Math.floor`）→ 写入 `showdownResults` 并把玩家状态复位为 `waiting`。
- `getState()`：**必须**做浅层扩散 + 深拷贝 `players/board/pots`，否则 Zustand 的引用不变会导致 React 不重渲染。
- `getCurrentHandHistory()`：仅在 `showdownResults` 存在时返回，供 store 落库。

### 6.2 AIEngine（`src/engine/ai/AIEngine.ts`）

全部为 `static`，入口是 `AIEngine.getDecision(player, gameState)`，分两条路径：

1. **翻前** → `getPreflopDecision`：用 `PreflopRanges.getHandTier` + `getPositionType` 拿到 `tier` 与位置；判断是否面对加注（`maxBet > bigBlind`）与是否已在盲注位（`player.bet > 0`）；查表得 GTO 建议；再由 `adjustActionByStyle` 用风格参数（VPIP/PFR/aggression/盲注保护）做概率化偏离；最后按 `minRaise`/筹码上限换算金额，越界转 all-in。
2. **翻后** → 启发式：手牌强度（`evaluateHand` 归一化）→ 底池赔率 → 位置系数 → `makeBaseDecision` 分三档（强牌价值下注 / 中等牌按赔率与隐含赔率 / 弱牌诈唬或过牌）→ `adjustDecisionByDifficulty` 用 `gtoAdherence` 注入随机失误、诈唬、慢打。

`processAITurns` 与 `processAITurnAsync` 已存在，但当前只有前者被 `GamePage` 使用（延迟由页面自己 `setTimeout` 控制）。

### 6.3 PreflopRanges（`src/engine/ai/PreflopRanges.ts`）

- `getHandTier(card1, card2, suited)` → `HandTier`（0 TRASH ~ 5 PREMIUM），规则是手写的对子/同花/连牌阈值。
- `getPositionType(playerPosition, totalPlayers, dealerIndex)` → `early | middle | late | blinds`（按相对庄位取模）。
- `getGTOAction(...)`：先处理盲注位已投注的底池赔率放宽，再按 `facingRaise` 走两套静态表（`getOpeningStrategy` / `getFacingRaiseStrategy`），返回 `{ action, raiseSize?, confidence }`；`raiseSize` 已乘上大盲。

调参就改这两张表，不要动 `AIEngine` 的调用约定。

### 6.4 GTOSolver（`src/engine/gto/GTOSolver.ts`）

输出 `GTOStrategy[]`（`action / frequency / expectedValue / reasoning`），归一化频率并降序排序，`[0]` 即推荐动作。

- 翻前：复用 `PreflopRanges`，再用 `tierToEquity` 估算权益，计算 `callEV` 与含弃牌率的 `raiseEV`，拼出「主建议 + 备选 + 少量弃牌」的混合策略。
- 翻后：`calculateCheckCallEV` / `calculateRaiseEV` / `calculateOptimalBluffFrequency`（`bet/(pot+bet)`，上限 30%）。
- `analyzeDecision` 目前未被 UI 使用，可用于复盘评分。
- 频率是启发式拟合，不是真正的 CFR 求解结果；调整时保持"频率之和 ≤ 1"的归一化逻辑。

### 6.5 handEvaluator（`src/utils/handEvaluator.ts`）

- 7 张牌 → `getCombinations(cards, 5)` 全枚举 → 逐个 `evaluateFiveCards` 取最大。
- 牌力用**整数 `value`** 编码：`rank * 1_000_000 + 主牌权重 * 1e4 + ...`（`compareHands` 先比 `rank` 再比 `value`）。改动编码必须同步检查 `AIEngine.evaluateHandStrength` 与 `GTOSolver.calculateHandStrength` 里对 `value % 1000000` 的用法。
- `detectDraws` 输出同花/顺子/卡顺/后门花与 outs，供强度加成。
- A 可作 1（A-2-3-4-5 顺子）与 14，两处特殊判断都要保留。

### 6.6 AI 回合驱动（`src/components/game/GamePage.tsx`）

这是全项目最需要注意的胶水层：

- 依赖数组刻意写成 `[gameState?.currentPlayerIndex, gameState?.phase]`，并用 `gameStateRef` / `executeActionRef` 读最新值；`eslint-disable-next-line react-hooks/exhaustive-deps` 是有意为之。
- `processingRef` 是防重入锁：AI 思考期间置 true，回调后、effect 清理时、摊牌时都必须复位，否则会卡死回合。
- 延迟取 `DEFAULT_AI_SPEED`（`constants/index.ts`，当前 300ms）。
- 人类回合由 `isHumanTurn && status === 'active'` 决定是否渲染 `ActionPanel`。
- 摊牌后不自动开新局，等用户点「继续下一局」→ `handleContinue` → `startNewHand()`。

### 6.7 持久化与统计

- `db.saveGame()` 每手牌 `add` 一条 `StoredGame`（`gameId` 复用同一个 `state.id`，不会合并）。
- 触发点：`gameStore.executePlayerAction` 检测到 `phase === 'showdown'` 时调用 `saveHandHistory()`。
- `StatsService.updateStatsFromHand()` 对每位玩家做移动平均，累计 `handsPlayed/handsWon/totalWinnings/vpip/pfr/aggression/winRate`。
- `AnalysisPage` 固定读 `'player-0'` 的统计，历史取最近 50 条。

## 7. 编码约定

### 7.1 样式

- 只用 Tailwind 语义色板：`primary`(#10B981)、`background` / `background-dark` / `background-darker`、`text` / `text-secondary` / `text-muted`、`error`、`warning`、`info`、`success`。**不要**新写 `bg-green-600` 之类硬编码色（首页 `App.tsx` 是历史遗留例外）。
- 深色玻璃拟态风格：`bg-xxx/80 backdrop-blur-md border border-white/10`。
- 进入动画统一用 `motion` + `initial/animate`，时长 0.2~0.5s。
- 中文文案 + emoji 图标是现有风格，保持一致。

### 7.2 代码风格

- ESLint 关闭了 `no-unused-vars` 与 `no-explicit-any`，但**不要**因此滥用 `any`；公共类型一律加到 `src/types/`。
- 引擎类用 `static` 方法或单一可变实例，不引入新的状态管理库。
- 新增可调参数放 `src/constants/index.ts` 或 `src/types/aiStyle.ts`，不要散落在组件里。
- 调试日志风格为 `console.log('[模块名] ...')`，现有代码大量使用，新增关键路径时保持同样前缀便于过滤。

## 8. 已知限制与陷阱（改代码前必读）

1. **Hooks 顺序**：`GamePage` 在 `if (!gameState) return ...` 之后还有一个 `useEffect`，属于违规写法但当前可运行。任何新增 Hook 必须移到提前 return 之前，否则会触发 "Rendered more hooks than during the previous render"。
2. **`ShowdownModal` 未被引用**：摊牌结果由 `PokerTable` 内部浮层渲染。若要改结算 UI，先确认改哪一处，避免改完没生效。
3. **边池未实现**：`GameState.pots` 是数组、类型上预留了 `eligiblePlayers`，但 `collectPot` 只累加进 `pots[0]`，`showdown` 也是全体均分。涉及 all-in 的多人底池结算并不精确。
4. **加注规则是简化的**：`state.minRaise` 被赋值为"当前最大下注额"（而非最小加注增量），`lastRaise` 在 raise 分支里实际恒为 0；`ActionPanel` 又把 `minRaise` 当作加注额下限使用。改加注相关逻辑时需同时改引擎与面板。
5. **`GameEngine.state.history` 始终为空**，手牌记录来自 `currentHandActions`；要补历史请走 `getCurrentHandHistory()`。
6. **同局多手共用 `gameId`**：`state.id` 只在构造时生成一次，保存记录时以此区分"一局游戏"而非"一手牌"。
7. **AI 只处理当前玩家**：`processAITurns` 不会循环推进，推进依赖 React effect 因 `currentPlayerIndex` 变化而再次触发。若把 AI 逻辑挪出 React，需要自己写循环并处理摊牌终止条件。
8. **统计口径**：`StatsService` 用的是移动平均，`aggression` 是每手比值的平均，不是标准意义的 (bet+raise)/call 汇总；修改统计前先确认展示端（`StatsOverview`）的换算方式。
9. **无路由库**：`App.tsx` 用 `useState<Page>` 切页，刷新会回到首页。新增页面需在三处出现：`Page` 联合类型、`if` 分支、导航按钮。

## 9. 常见改动配方

| 目标               | 改动位置                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 调 AI 强弱         | `constants/index.ts` 的 `AI_DIFFICULTY_CONFIG`（`gtoAdherence` / `bluffFrequency` / `slowPlayFrequency`）                                                                                    |
| 调 AI 性格         | `types/aiStyle.ts` 的 `AI_STYLES`；难度对应风格分布在 `assignRandomStyle`                                                                                                                        |
| 改翻前范围         | `engine/ai/PreflopRanges.ts` 的分级阈值与两张策略表                                                                                                                                                  |
| 改 GTO 建议文案/EV | `engine/gto/GTOSolver.ts` 的 `generateReasoning` / `getPreflopStrategy`                                                                                                                          |
| 加一种玩家动作     | `types` 的 `ActionType` → `constants` 的 `ACTION_NAMES` → `GameEngine.executeAction` 的 `switch` → `getAvailableActions` → `ActionPanel` 按钮 → `AIEngine`/`GTOSolver` 的取值 |
| 加统计数据         | `types` 的 `PlayerStats` → `services/statsService.ts` 累计逻辑 → `StatsOverview` 展示 → 旧数据兼容（缺字段按 0 处理）                                                                       |
| 改牌桌座位/布局    | `components/game/PokerTable.tsx` 的 `getPlayerPosition`（椭圆半径百分比）                                                                                                                          |
| 改 AI 思考速度     | `constants/index.ts` 的 `AI_SPEED_CONFIG` / `DEFAULT_AI_SPEED`                                                                                                                                   |

## 10. 数据模型速查

```ts
GameState {
  players, board, pots[], currentPlayerIndex, dealerIndex,
  smallBlindIndex, bigBlindIndex, phase, smallBlind, bigBlind,
  minRaise, lastRaise, deck, history[], showdownResults?
}
Player { id, type: 'human'|'ai', difficulty?, aiStyle?, chips, bet,
         cards[], status, position, hasActed, isDealer/isSmallBlind/isBigBlind }
phase: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
status: 'waiting' | 'active' | 'folded' | 'all-in' | 'out'
```

- `waiting` 与 `active` 在引擎里几乎等价（`canAct` 判断两者都放行）；`out` 表示筹码耗尽。
- 筹码与下注都是整数，货币单位统一为 `$`。
- 手牌点数用 `'T'` 表示 10，花色为 `hearts|diamonds|clubs|spades`。
