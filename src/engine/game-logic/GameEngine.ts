import { GameState, Player, Card, GamePhase, PlayerAction, ActionType, Pot, GameConfig, HandHistory, ActionLogEntry } from '../../types';
import { createDeck, shuffleDeck, dealCards } from '../../utils/deck';
import { evaluateHand, compareHands } from '../../utils/handEvaluator';
import { assignRandomStyle } from '../../types/aiStyle';

export class GameEngine {
  private state: GameState;
  private currentHandActions: Array<{
    playerId: string;
    action: PlayerAction;
    phase: GamePhase;
  }> = [];
  private raiseCountThisRound: number = 0; // 当前回合的加注次数
  private readonly MAX_RAISES_PER_ROUND = 4; // 每轮最多允许4次加注
  private actionSeq: number = 0; // 本手牌的行动序号

  constructor(config: GameConfig) {
    this.state = this.initializeGame(config);
  }

  // 初始化游戏
  private initializeGame(config: GameConfig): GameState {
    const players: Player[] = [];
    
    // 创建玩家
    for (let i = 0; i < config.playerCount; i++) {
      const isAI = i !== 0;
      const aiStyle = isAI ? assignRandomStyle(config.aiDifficulty) : undefined;
      
      players.push({
        id: `player-${i}`,
        name: i === 0 ? '你' : `AI ${i}`,
        type: i === 0 ? 'human' : 'ai',
        difficulty: i === 0 ? undefined : config.aiDifficulty,
        aiStyle: aiStyle,
        chips: config.startingChips,
        bet: 0,
        cards: [],
        status: 'waiting',
        position: i,
        hasActed: false,
        isDealer: i === 0,
        isSmallBlind: i === 1 % config.playerCount,
        isBigBlind: i === 2 % config.playerCount,
      });
    }

    console.log('[GameEngine] Players initialized with styles:', 
      players.filter(p => p.type === 'ai').map(p => ({ name: p.name, style: p.aiStyle }))
    );

    return {
      id: `game-${Date.now()}`,
      players,
      board: [],
      pots: [{ amount: 0, eligiblePlayers: players.map(p => p.id) }],
      currentPlayerIndex: 3 % config.playerCount,
      dealerIndex: 0,
      smallBlindIndex: 1 % config.playerCount,
      bigBlindIndex: 2 % config.playerCount,
      phase: 'preflop',
      smallBlind: config.smallBlind,
      bigBlind: config.bigBlind,
      minRaise: config.bigBlind,
      lastRaise: config.bigBlind,
      deck: shuffleDeck(createDeck()),
      history: [],
      actionLog: [],
    };
  }

  // 开始新一局
  startNewHand(): void {
    console.log('[GameEngine] ===== Starting new hand =====');
    
    // 重置当前手牌的行动记录和加注计数
    this.currentHandActions = [];
    this.raiseCountThisRound = 0;
    this.actionSeq = 0;
    this.state.actionLog = [];
    
    const deck = shuffleDeck(createDeck());

    // 重置玩家状态：没有筹码的玩家本局不参与
    this.state.players.forEach(player => {
      player.cards = [];
      player.bet = 0;
      player.status = player.chips > 0 ? 'waiting' : 'out';
      player.hasActed = false;
    });

    const eligibleCount = this.state.players.filter(player => player.chips > 0).length;
    if (eligibleCount < 2) {
      // 不足两人有筹码，本局无法开始，保持暂停等待玩家重新开局
      console.warn('[GameEngine] Not enough players with chips, hand paused');
      this.state.players.forEach(player => {
        player.isDealer = false;
        player.isSmallBlind = false;
        player.isBigBlind = false;
      });
      return;
    }

    // 移动庄家与盲注位置（没有筹码的座位直接跳过）
    this.state.dealerIndex = this.findNextSeatWithChips(this.state.dealerIndex);
    this.state.smallBlindIndex = this.findNextSeatWithChips(this.state.dealerIndex);
    this.state.bigBlindIndex = this.findNextSeatWithChips(this.state.smallBlindIndex);
    const firstToActIndex = this.findNextSeatWithChips(this.state.bigBlindIndex);
    this.state.currentPlayerIndex = firstToActIndex === -1
      ? this.state.bigBlindIndex
      : firstToActIndex;

    console.log('[GameEngine] Positions:', {
      dealer: this.state.dealerIndex,
      sb: this.state.smallBlindIndex,
      bb: this.state.bigBlindIndex,
      current: this.state.currentPlayerIndex,
      totalPlayers: this.state.players.length
    });

    // 更新盲注位置标记
    this.state.players.forEach((player, index) => {
      player.isDealer = index === this.state.dealerIndex;
      player.isSmallBlind = index === this.state.smallBlindIndex;
      player.isBigBlind = index === this.state.bigBlindIndex;
    });

    // 发底牌
    let currentDeck = deck;
    this.state.players.forEach(player => {
      if (player.status !== 'out') {
        const { dealt, remaining } = dealCards(currentDeck, 2);
        player.cards = dealt;
        currentDeck = remaining;
        player.status = 'active';
      }
    });

    console.log('[GameEngine] Players after dealing:', this.state.players.map(p => ({
      name: p.name,
      status: p.status,
      chips: p.chips,
      cards: p.cards.length
    })));

    // 收取盲注
    this.collectBlinds();

    this.state.deck = currentDeck;
    this.state.board = [];
    this.state.phase = 'preflop';
    this.state.pots = [{ amount: 0, eligiblePlayers: this.state.players.filter(p => p.status !== 'out').map(p => p.id) }];
    this.state.showdownResults = undefined; // 清除上一局的结算结果

    // 盲注直接把玩家压成全下、或只剩一名玩家还能行动且已无需跟注时，
    // 不再等待任何玩家（尤其是没有筹码的玩家），直接补齐公共牌进入摊牌
    const actionablePlayers = this.getActionablePlayers();
    if (
      actionablePlayers.length === 0
      || (actionablePlayers.length === 1 && actionablePlayers[0].bet >= this.getMaxBet())
    ) {
      this.runOutBoardToShowdown();
    }

    console.log('[GameEngine] Hand started, current player index:', this.state.currentPlayerIndex);
    console.log('[GameEngine] Current player:', this.state.players[this.state.currentPlayerIndex]?.name);
  }

  // 收取盲注
  private collectBlinds(): void {
    const sbPlayer = this.state.players[this.state.smallBlindIndex];
    const bbPlayer = this.state.players[this.state.bigBlindIndex];

    if (sbPlayer && sbPlayer.status !== 'out') {
      const sbAmount = Math.min(sbPlayer.chips, this.state.smallBlind);
      sbPlayer.chips -= sbAmount;
      sbPlayer.bet = sbAmount;
      if (sbPlayer.chips === 0) sbPlayer.status = 'all-in';
    }

    if (bbPlayer && bbPlayer.status !== 'out') {
      const bbAmount = Math.min(bbPlayer.chips, this.state.bigBlind);
      bbPlayer.chips -= bbAmount;
      bbPlayer.bet = bbAmount;
      if (bbPlayer.chips === 0) bbPlayer.status = 'all-in';
    }

    // minRaise 记录“最小加注增量”，翻牌前为一个大盲
    this.state.minRaise = this.state.bigBlind;
    this.state.lastRaise = this.state.bigBlind;
  }

  // 执行玩家动作
  executeAction(playerId: string, action: PlayerAction): boolean {
    console.log('[GameEngine] executeAction called:', playerId, action.type);
    
    const player = this.state.players.find(p => p.id === playerId);
    const currentPlayer = this.state.players[this.state.currentPlayerIndex];
    
    if (!player) {
      console.error('[GameEngine] Player not found:', playerId);
      return false;
    }
    
    if (player.id !== currentPlayer?.id) {
      console.error('[GameEngine] Not current player:', {
        playerId: player.id,
        currentPlayerId: currentPlayer?.id
      });
      return false;
    }

    // 没有筹码（已全下）或已弃牌 / 出局的玩家不允许再行动
    if (!this.canPlayerAct(player)) {
      console.error('[GameEngine] Player cannot act now:', {
        playerId: player.id,
        status: player.status,
        chips: player.chips
      });
      return false;
    }

    console.log('[GameEngine] Executing action for:', player.name);
    
    // 记录行动到历史
    this.currentHandActions.push({
      playerId,
      action,
      phase: this.state.phase
    });
    
    // 标记玩家已行动（关键修复）
    player.hasActed = true;

    const betBefore = player.bet;

    switch (action.type) {
      case 'fold':
        player.status = 'folded';
        break;

      case 'check':
        if (player.bet < this.getMaxBet()) {
          console.error('[GameEngine] Cannot check, bet mismatch');
          return false;
        }
        break;

      case 'call': {
        const callAmount = Math.min(this.getMaxBet() - player.bet, player.chips);
        player.chips -= callAmount;
        player.bet += callAmount;
        if (player.chips === 0) player.status = 'all-in';
        break;
      }

      case 'raise': {
        // 检查加注次数限制
        if (this.raiseCountThisRound >= this.MAX_RAISES_PER_ROUND) {
          console.warn('[GameEngine] Max raises reached this round, converting to call');
          // 超过限制，转为跟注
          const callAmount = Math.min(this.getMaxBet() - player.bet, player.chips);
          player.chips -= callAmount;
          player.bet += callAmount;
          if (player.chips === 0) player.status = 'all-in';
          break;
        }

        const maxBetBeforeRaise = this.getMaxBet();
        const amountToCall = maxBetBeforeRaise - player.bet;

        // 投入额没有超过跟注额时，等同于跟注，不构成加注，也不重开本轮行动权
        if (action.amount <= amountToCall) {
          const callAmount = Math.min(amountToCall, player.chips);
          player.chips -= callAmount;
          player.bet += callAmount;
          if (player.chips === 0) player.status = 'all-in';
          break;
        }

        // 加注至少要抬高一个最小加注增量；筹码不足时以全下为准
        const minRaiseTotal = amountToCall + this.state.minRaise;
        const raiseAmount = Math.min(
          Math.max(action.amount, Math.min(minRaiseTotal, player.chips)),
          player.chips
        );

        player.chips -= raiseAmount;
        player.bet += raiseAmount;
        if (player.chips === 0) player.status = 'all-in';

        const raiseIncrement = player.bet - maxBetBeforeRaise;

        // 只有完整加注（抬高额达到最小加注增量）才重开其他玩家的行动权，
        // 筹码不足形成的短码全下不重开，已行动过的玩家只能跟注或弃牌
        if (raiseIncrement >= this.state.minRaise) {
          this.state.lastRaise = raiseIncrement;
          this.state.minRaise = raiseIncrement;

          this.state.players.forEach(p => {
            if (p.id !== player.id && (p.status === 'active' || p.status === 'waiting')) {
              p.hasActed = false;
            }
          });
        }

        // 增加加注计数
        this.raiseCountThisRound++;
        break;
      }

      case 'all-in': {
        const oldMaxBet = this.getMaxBet();
        const allInAmount = player.chips;
        player.bet += allInAmount;
        player.chips = 0;
        player.status = 'all-in';

        const allInIncrement = player.bet - oldMaxBet;
        // 只有达到最小加注增量的全下才算加注，才重开其他玩家的行动权
        if (allInIncrement >= this.state.minRaise) {
          this.state.lastRaise = allInIncrement;
          this.state.minRaise = allInIncrement;

          this.state.players.forEach(p => {
            if (p.id !== player.id && (p.status === 'active' || p.status === 'waiting')) {
              p.hasActed = false;
            }
          });
        }
        break;
      }
    }

    // 记录出牌步骤（供时序标记、动作播报与时间轴回溯使用）
    const potNow = this.state.pots.reduce((sum, pot) => sum + pot.amount, 0)
      + this.state.players.reduce((sum, p) => sum + p.bet, 0);
    const logEntry: ActionLogEntry = {
      seq: ++this.actionSeq,
      playerId: player.id,
      playerName: player.name,
      playerType: player.type,
      type: action.type,
      amount: player.bet - betBefore,
      phase: this.state.phase,
      betAfter: player.bet,
      chipsAfter: player.chips,
      potAfter: potNow,
      timestamp: action.timestamp || Date.now(),
    };
    this.state.actionLog.push(logEntry);

    console.log('[GameEngine] Action executed, moving to next player');
    this.moveToNextPlayer();
    return true;
  }

  // 玩家是否还能行动：没有筹码（全下/出局）、已弃牌的玩家都不参与行动
  private canPlayerAct(player: Player): boolean {
    return (player.status === 'active' || player.status === 'waiting') && player.chips > 0;
  }

  // 当前还能行动的玩家
  private getActionablePlayers(): Player[] {
    return this.state.players.filter(player => this.canPlayerAct(player));
  }

  // 从指定座位顺时针找到下一个还有筹码的玩家，找不到返回 -1
  private findNextSeatWithChips(fromIndex: number): number {
    const total = this.state.players.length;
    for (let offset = 1; offset <= total; offset++) {
      const index = (fromIndex + offset) % total;
      if (this.state.players[index].chips > 0) return index;
    }
    return -1;
  }

  // 从指定座位顺时针找到下一个还能行动的玩家，找不到返回 -1
  private findNextActionableIndex(fromIndex: number): number {
    const total = this.state.players.length;
    for (let offset = 1; offset <= total; offset++) {
      const index = (fromIndex + offset) % total;
      if (this.canPlayerAct(this.state.players[index])) return index;
    }
    return -1;
  }

  // 移动到下一个玩家
  private moveToNextPlayer(): void {
    console.log('[GameEngine] moveToNextPlayer called');

    // 还在手牌中的玩家（含 all-in）
    const playersInHand = this.state.players.filter(p =>
      p.status !== 'folded' && p.status !== 'out'
    );
    // 还能行动的玩家（不含 all-in / 没有筹码的玩家）
    const actionablePlayers = this.getActionablePlayers();

    console.log('[GameEngine] Actionable players:', actionablePlayers.length, 'Players in hand:', playersInHand.length);

    // 只剩一个人在手牌中（其他人都弃牌了），直接获胜
    if (playersInHand.length <= 1) {
      console.log('[GameEngine] Only 1 or less players in hand, going to showdown');
      this.state.phase = 'showdown';
      this.showdown();
      return;
    }

    // 只剩一名能行动的玩家：只有还需要补齐跟注时才给他行动机会，
    // 否则下注已结束（其余对手都已全下），直接跑完公共牌
    if (actionablePlayers.length === 1) {
      const lonePlayer = actionablePlayers[0];
      if (lonePlayer.bet < this.getMaxBet()) {
        this.state.currentPlayerIndex = this.state.players.indexOf(lonePlayer);
        return;
      }
      console.log('[GameEngine] Only one actionable player and no call needed, running out board');
      this.advanceStreet();
      return;
    }

    // 没有能行动的玩家（全部 all-in）：不再等待没有筹码的玩家，补齐公共牌并摊牌
    if (actionablePlayers.length === 0) {
      console.log('[GameEngine] No actionable players left, running out board');
      this.runOutBoardToShowdown();
      return;
    }

    // 本轮下注结束，进入下一条街
    if (this.isRoundComplete()) {
      console.log('[GameEngine] Round complete, advancing phase');
      this.advanceStreet();
      return;
    }

    // 找到下一个能行动的玩家（跳过全下 / 没有筹码的玩家）
    const nextIndex = this.findNextActionableIndex(this.state.currentPlayerIndex);

    // 如果找不到能行动的玩家，直接跑完公共牌
    if (nextIndex === -1) {
      console.warn('[GameEngine] No actionable player found, running out board');
      this.runOutBoardToShowdown();
      return;
    }

    this.state.currentPlayerIndex = nextIndex;
    console.log('[GameEngine] Next player:', this.state.players[nextIndex].name, 'index:', nextIndex);
  }

  // 推进到下一条街；如果新街道已经没有人能继续下注，直接跑完剩余公共牌
  private advanceStreet(): void {
    this.advancePhase();

    if (this.state.phase === 'showdown') return;

    if (this.getActionablePlayers().length <= 1) {
      this.runOutBoardToShowdown();
    }
  }

  // 无人可继续行动（全部 all-in 或只剩一名玩家）时，补齐剩余公共牌并摊牌
  private runOutBoardToShowdown(): void {
    let guard = 0;
    while (this.state.phase !== 'showdown' && guard < 5) {
      this.advancePhase();
      guard++;
    }

    if (this.state.phase !== 'showdown') {
      this.state.phase = 'showdown';
      this.showdown();
    }
  }

  // 检查当前轮是否完成
  private isRoundComplete(): boolean {
    const activePlayers = this.state.players.filter(p => 
      p.status === 'active' || p.status === 'waiting'
    );
    
    if (activePlayers.length === 0) return true;

    const maxBet = this.getMaxBet();
    
    // 关键修复：所有活跃玩家必须：
    // 1. 下注额等于最大下注（或 all-in）
    // 2. 并且已经在当前轮行动过
    return activePlayers.every(p => 
      (p.bet === maxBet || p.status === 'all-in') && p.hasActed
    );
  }

  // 推进游戏阶段
  private advancePhase(): void {
    // 检查是否只剩一个活跃玩家（其他人都弃牌了）
    const playersInHand = this.state.players.filter(p =>
      p.status !== 'folded' && p.status !== 'out'
    );

    if (playersInHand.length === 1) {
      // 只剩一个玩家，直接摊牌结算（写入结果，前端才能进入结算展示）
      // 底注由 showdown 内部统一收集，避免重复计入底池
      this.state.phase = 'showdown';
      this.showdown();
      return;
    }

    // 先收集当前轮的下注到底池
    this.collectPot();
    
    // 重置加注计数
    this.raiseCountThisRound = 0;

    // 重置玩家下注和行动状态
    this.state.players.forEach(player => {
      if (player.status === 'active' || player.status === 'waiting') {
        player.status = 'active';
      }
      player.bet = 0;
      player.hasActed = false; // 新阶段重置行动标志
    });

    // 推进阶段
    switch (this.state.phase) {
      case 'preflop':
        this.dealFlop();
        this.state.phase = 'flop';
        break;
      case 'flop':
        this.dealTurn();
        this.state.phase = 'turn';
        break;
      case 'turn':
        this.dealRiver();
        this.state.phase = 'river';
        break;
      case 'river':
        this.state.phase = 'showdown';
        this.showdown();
        return; // showdown后不需要设置下一个玩家
    }

    this.state.minRaise = this.state.bigBlind;
    this.state.lastRaise = 0;

    // 重置当前玩家为庄家后第一个还能行动的玩家（跳过全下 / 没有筹码的玩家）
    const nextPlayerIndex = this.findNextActionableIndex(this.state.dealerIndex);
    if (nextPlayerIndex === -1) {
      // 没有能行动的玩家时保持索引不变，由调用方继续跑完公共牌
      console.warn('[GameEngine] No actionable player found after phase advance');
      return;
    }

    this.state.currentPlayerIndex = nextPlayerIndex;
  }

  // 发翻牌
  private dealFlop(): void {
    const { dealt, remaining } = dealCards(this.state.deck, 3);
    this.state.board = dealt;
    this.state.deck = remaining;
  }

  // 发转牌
  private dealTurn(): void {
    const { dealt, remaining } = dealCards(this.state.deck, 1);
    this.state.board.push(dealt[0]);
    this.state.deck = remaining;
  }

  // 发河牌
  private dealRiver(): void {
    const { dealt, remaining } = dealCards(this.state.deck, 1);
    this.state.board.push(dealt[0]);
    this.state.deck = remaining;
  }

  // 收集底池
  private collectPot(): void {
    const totalBet = this.state.players.reduce((sum, p) => sum + p.bet, 0);
    this.state.pots[0].amount += totalBet;
  }

  // 摊牌
  private showdown(): void {
    console.log('[GameEngine] ===== Showdown =====');
    const activePlayers = this.state.players.filter(p => 
      p.status !== 'folded' && p.status !== 'out'
    );

    console.log('[GameEngine] Active players for showdown:', activePlayers.map(p => ({
      name: p.name,
      status: p.status,
      cards: p.cards,
      chips: p.chips
    })));

    if (activePlayers.length === 0) return;

    // 收集最后一轮的下注
    this.collectPot();

    console.log('[GameEngine] Board cards:', this.state.board);
    console.log('[GameEngine] Total pot:', this.state.pots.reduce((sum, pot) => sum + pot.amount, 0));

    // 评估每个玩家的手牌
    const evaluations = activePlayers.map(player => {
      const hand = evaluateHand([...player.cards, ...this.state.board]);
      console.log('[GameEngine] Player hand evaluation:', {
        player: player.name,
        cards: player.cards,
        handName: hand.name,
        handRank: hand.rank,
        handValue: hand.value
      });
      return {
        player,
        hand
      };
    });

    // 找出最好的手牌
    evaluations.sort((a, b) => compareHands(b.hand, a.hand));

    // 分配底池
    const totalPot = this.state.pots.reduce((sum, pot) => sum + pot.amount, 0);
    const winners = evaluations.filter(e => 
      compareHands(e.hand, evaluations[0].hand) === 0
    );

    console.log('[GameEngine] Winners:', winners.map(w => w.player.name));

    const winAmount = Math.floor(totalPot / winners.length);
    
    // 存储结算结果
    this.state.showdownResults = evaluations.map(({ player, hand }) => {
      const isWinner = winners.some(w => w.player.id === player.id);
      if (isWinner) {
        player.chips += winAmount;
      }
      return {
        player,
        hand,
        winAmount: isWinner ? winAmount : 0,
        isWinner
      };
    });

    // 清空底池
    this.state.pots = [{ amount: 0, eligiblePlayers: [] }];
    
    // 重置所有玩家状态为 waiting（准备下一局）
    this.state.players.forEach(player => {
      if (player.status !== 'out') {
        player.status = 'waiting';
      }
    });
    
    console.log('[GameEngine] ===== Showdown complete =====');
  }

  // 获取当前最大下注
  private getMaxBet(): number {
    return Math.max(...this.state.players.map(p => p.bet), 0);
  }

  // 获取游戏状态
  getState(): GameState {
    // 深拷贝关键数组，确保引用变化能触发 React 更新
    return {
      ...this.state,
      players: this.state.players.map(p => ({
        ...p,
        cards: [...p.cards]
      })),
      board: [...this.state.board],
      actionLog: this.state.actionLog.map(entry => ({ ...entry })),
      pots: this.state.pots.map(pot => ({
        ...pot,
        eligiblePlayers: [...pot.eligiblePlayers]
      }))
    };
  }

  // 获取当前玩家
  getCurrentPlayer(): Player | undefined {
    // 摊牌阶段没有当前玩家
    if (this.state.phase === 'showdown') {
      console.log('[GameEngine] Phase is showdown, no current player');
      return undefined;
    }
    
    const currentPlayer = this.state.players[this.state.currentPlayerIndex];
    
    if (!currentPlayer) {
      console.error('[GameEngine] No player at current index:', this.state.currentPlayerIndex);
      return undefined;
    }
    
    console.log('[GameEngine] getCurrentPlayer:', {
      name: currentPlayer.name,
      status: currentPlayer.status,
      index: this.state.currentPlayerIndex
    });
    
    // 返回当前玩家（不过滤状态，让调用方决定如何处理）
    return currentPlayer;
  }

  // 获取可用动作
  getAvailableActions(playerId: string): ActionType[] {
    const player = this.state.players.find(p => p.id === playerId);
    if (!player || player.status !== 'active') return [];

    const actions: ActionType[] = ['fold'];
    const maxBet = this.getMaxBet();

    if (player.bet === maxBet) {
      actions.push('check');
    } else {
      actions.push('call');
    }

    if (player.chips > 0) {
      actions.push('raise');
      actions.push('all-in');
    }

    return actions;
  }

  // 获取当前手牌历史
  getCurrentHandHistory(): HandHistory | null {
    if (!this.state.showdownResults) return null;

    return {
      id: this.state.id,
      timestamp: Date.now(),
      players: this.state.players.map(p => ({ ...p })),
      board: [...this.state.board],
      pots: this.state.pots.map(pot => ({ ...pot })),
      actions: [...this.currentHandActions],
      winners: this.state.showdownResults
        .filter(r => r.isWinner)
        .map(r => ({
          playerId: r.player.id,
          amount: r.winAmount,
          hand: r.hand.name
        }))
    };
  }
}
