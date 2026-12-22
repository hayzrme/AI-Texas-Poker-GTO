import { ActionLogEntry, Card, GamePhase, HandEvaluation, ShowdownResult } from '../types';
import { PHASE_NAMES, RANK_VALUES, SUIT_SYMBOLS } from '../constants';

type StreetPhase = Exclude<GamePhase, 'showdown'>;

// 逐条街的下注复盘
export interface StreetStep {
  id: string;
  phase: StreetPhase;
  label: string;
  title: string;
  insight: string;
  actions: ActionLogEntry[];
  board: Card[];        // 该阶段结束时的公共牌
  potStart: number;
  potEnd: number;
  aggressors: string[]; // 本阶段加注/全下的玩家
  folded: string[];     // 本阶段弃牌的玩家
}

// 最终结果（一页讲完）
export interface ShowdownOutcome {
  ranked: ShowdownResult[];
  winners: ShowdownResult[];
  totalPot: number;
  decisiveTitle: string;
  decisiveDetail: string;
}

export interface ShowdownReview {
  streetSteps: StreetStep[];
  outcome: ShowdownOutcome;
}

export function formatCard(card: Card): string {
  return `${card.rank}${SUIT_SYMBOLS[card.suit]}`;
}

export function formatCards(cards: Card[]): string {
  return cards.map(formatCard).join(' ');
}

export function compareHandStrength(a: HandEvaluation, b: HandEvaluation): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return a.value - b.value;
}

const STREET_ORDER: StreetPhase[] = ['preflop', 'flop', 'turn', 'river'];

const STREET_BOARD_COUNT: Record<StreetPhase, number> = {
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
};

export function buildStreetSteps(actionLog: ActionLogEntry[], board: Card[]): StreetStep[] {
  const steps: StreetStep[] = [];
  let potStart = 0;

  STREET_ORDER.forEach(phase => {
    const visibleCount = STREET_BOARD_COUNT[phase];
    // 公共牌没有发到该阶段，说明本手牌提前结束
    if (phase !== 'preflop' && board.length < visibleCount) return;

    const actions = actionLog.filter(entry => entry.phase === phase);
    const raises = actions.filter(entry => entry.type === 'raise' || entry.type === 'all-in');
    const folds = Array.from(new Set(
      actions.filter(entry => entry.type === 'fold').map(entry => entry.playerName)
    ));
    const potEnd = actions.length > 0 ? actions[actions.length - 1].potAfter : potStart;
    const visibleBoard = board.slice(0, visibleCount);

    const insights: string[] = [];
    if (visibleBoard.length > 0) {
      insights.push(`公共牌 ${formatCards(visibleBoard)}。`);
    }

    if (actions.length === 0) {
      insights.push(
        phase === 'preflop'
          ? '本阶段没有行动记录。'
          : '本阶段没有下注行动（此前已全下，直接发牌）。'
      );
    } else {
      insights.push(
        raises.length > 0
          ? `共 ${actions.length} 次行动、${raises.length} 次加注/全下，最后的主动方是 ${raises[raises.length - 1].playerName}。`
          : `共 ${actions.length} 次行动，本阶段无人加注，节奏偏保守。`
      );
      insights.push(`底池从 $${potStart} 增至 $${potEnd}（+$${potEnd - potStart}）。`);
      if (folds.length > 0) {
        insights.push(`${folds.join('、')} 在本阶段弃牌。`);
      }
    }

    steps.push({
      id: `street-${phase}`,
      phase,
      label: PHASE_NAMES[phase],
      title: `${PHASE_NAMES[phase]}：${actions.length > 0 ? `${actions.length} 次行动` : '无行动'}`,
      insight: insights.join(''),
      actions,
      board: visibleBoard,
      potStart,
      potEnd,
      aggressors: Array.from(new Set(raises.map(entry => entry.playerName))),
      folded: folds,
    });

    potStart = potEnd;
  });

  return steps;
}

// 找出同牌型下第一个决定胜负的关键牌
function findDecisiveCard(winners: Card[], losers: Card[]) {
  const length = Math.min(winners.length, losers.length);
  for (let i = 0; i < length; i++) {
    if (RANK_VALUES[winners[i].rank] !== RANK_VALUES[losers[i].rank]) {
      return {
        position: i + 1,
        winCard: winners[i],
        loseCard: losers[i],
      };
    }
  }
  return null;
}

export function buildShowdownOutcome(results: ShowdownResult[], totalPot: number): ShowdownOutcome {
  const ranked = [...results].sort((a, b) => compareHandStrength(b.hand, a.hand));
  const winners = results.filter(result => result.isWinner);
  const best = ranked[0];
  const coWinners = ranked.filter(item => compareHandStrength(item.hand, best.hand) === 0);
  const runnerUp = ranked.find(item => compareHandStrength(item.hand, best.hand) < 0);

  let decisiveTitle = '结果';
  let decisiveDetail = '';

  if (coWinners.length > 1) {
    decisiveTitle = '牌力完全相同，平分底池';
    decisiveDetail = `${coWinners.map(item => item.player.name).join(' 与 ')} 的最佳牌型同为「${best.hand.name}」，且五个点数逐一相同，按规则平分底池。`;
  } else if (!runnerUp) {
    decisiveTitle = '无需比牌';
    decisiveDetail = `${best.player.name} 是唯一未弃牌的玩家，其他玩家全部弃牌，因此直接赢得底池。`;
  } else if (best.hand.rank !== runnerUp.hand.rank) {
    decisiveTitle = '胜负关键：牌型等级更高';
    decisiveDetail = `${best.player.name} 的「${best.hand.name}」在第 ${best.hand.rank + 1} 级，${runnerUp.player.name} 的「${runnerUp.hand.name}」在第 ${runnerUp.hand.rank + 1} 级。等级高者胜出，因此 ${best.player.name} 赢得底池。`;
  } else {
    const decisive = findDecisiveCard(best.hand.cards, runnerUp.hand.cards);
    decisiveTitle = '胜负关键：同牌型比较点数';
    decisiveDetail = decisive
      ? `双方同为「${best.hand.name}」，从最大的牌开始逐张比较：第 ${decisive.position} 张 ${best.player.name} 的 ${formatCard(decisive.winCard)} 大于 ${runnerUp.player.name} 的 ${formatCard(decisive.loseCard)}，因此 ${best.player.name} 胜出。`
      : `双方同为「${best.hand.name}」且五个点数完全相同，按规则平分底池。`;
  }

  return { ranked, winners, totalPot, decisiveTitle, decisiveDetail };
}

export function buildShowdownReview(
  results: ShowdownResult[],
  board: Card[],
  actionLog: ActionLogEntry[],
  totalPot: number
): ShowdownReview {
  return {
    streetSteps: buildStreetSteps(actionLog, board),
    outcome: buildShowdownOutcome(results, totalPot),
  };
}
