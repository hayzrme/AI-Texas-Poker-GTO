import { Card, HandEvaluation, ShowdownResult } from '../types';
import { RANK_VALUES, SUIT_SYMBOLS } from '../constants';

export type ShowdownStepKind = 'intro' | 'reveal' | 'construct' | 'compare' | 'decisive' | 'payout';

export interface CardHighlight {
  playerId: string;
  hole: Card[];   // 最佳五张中来自底牌的部分
  board: Card[];  // 最佳五张中来自公共牌的部分
}

export interface ShowdownStep {
  id: string;
  kind: ShowdownStepKind;
  title: string;
  detail: string;
  playerId?: string;
  highlight?: CardHighlight;
  revealedPlayerIds: string[];
}

export interface ShowdownExplanation {
  steps: ShowdownStep[];
  ranked: ShowdownResult[]; // 按牌力从强到弱
  totalPot: number;
}

// 牌型等级梯度（由弱到强），用于展示判定依据
export const HAND_RANK_LADDER = [
  '高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺', '皇家同花顺'
];

export function formatCard(card: Card): string {
  return `${card.rank}${SUIT_SYMBOLS[card.suit]}`;
}

export function formatCards(cards: Card[]): string {
  return cards.map(formatCard).join(' ');
}

function isSameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

// 比较两手牌强弱：返回 >0 表示 a 更强
function compareStrength(a: HandEvaluation, b: HandEvaluation): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return a.value - b.value;
}

export function compareHandStrength(a: HandEvaluation, b: HandEvaluation): number {
  return compareStrength(a, b);
}

// 拆分最佳五张：分别来自底牌与公共牌
function splitBestFive(result: ShowdownResult, board: Card[]): CardHighlight {
  const remaining = [...result.hand.cards];
  const hole: Card[] = [];

  result.player.cards.forEach(card => {
    const index = remaining.findIndex(item => isSameCard(item, card));
    if (index >= 0) {
      hole.push(remaining[index]);
      remaining.splice(index, 1);
    }
  });

  // 仅在公共牌中出现的牌，保持与最佳五张一致
  const usedBoard = remaining.filter(card => board.some(item => isSameCard(item, card)));
  return { playerId: result.player.id, hole, board: usedBoard };
}

// 找出同牌型下第一个决定胜负的关键牌
function findDecisiveCard(winners: Card[], losers: Card[]) {
  const length = Math.min(winners.length, losers.length);
  for (let i = 0; i < length; i++) {
    const winValue = RANK_VALUES[winners[i].rank];
    const loseValue = RANK_VALUES[losers[i].rank];
    if (winValue !== loseValue) {
      return {
        position: i + 1,
        winCard: winners[i],
        loseCard: losers[i],
      };
    }
  }
  return null;
}

export function buildShowdownExplanation(
  results: ShowdownResult[],
  board: Card[],
  totalPot: number
): ShowdownExplanation {
  const seatOrder = [...results].sort((a, b) => a.player.position - b.player.position);
  const ranked = [...results].sort((a, b) => compareStrength(b.hand, a.hand));

  const steps: ShowdownStep[] = [];
  const revealed: string[] = [];

  steps.push({
    id: 'intro',
    kind: 'intro',
    title: '摊牌：开始结果推导',
    detail: `${seatOrder.length} 名玩家进入摊牌，底池共 $${totalPot}。接下来分步展示：亮底牌 → 最佳五张牌构成 → 牌型强弱排序 → 胜负关键点 → 底池分配。`,
    revealedPlayerIds: [],
  });

  seatOrder.forEach(result => {
    revealed.push(result.player.id);

    steps.push({
      id: `reveal-${result.player.id}`,
      kind: 'reveal',
      title: `${result.player.name} 亮出底牌`,
      detail: board.length > 0
        ? `底牌为 ${formatCards(result.player.cards)}，将与公共牌 ${formatCards(board)} 组合，从 7 张牌中选出最强的 5 张。`
        : `底牌为 ${formatCards(result.player.cards)}。对手已全部弃牌，本局没有公共牌。`,
      playerId: result.player.id,
      revealedPlayerIds: [...revealed],
    });

    const highlight = splitBestFive(result, board);
    const totalCards = result.player.cards.length + board.length;
    steps.push({
      id: `construct-${result.player.id}`,
      kind: 'construct',
      title: `${result.player.name} 的最终牌型：${result.hand.name}`,
      detail: totalCards < 5
        ? `本局未发完公共牌，${result.player.name} 仅亮出底牌 ${formatCards(result.player.cards)}，无需组成五张牌型。`
        : `最佳五张为 ${formatCards(result.hand.cards)}，其中底牌贡献 ${highlight.hole.length} 张、公共牌贡献 ${highlight.board.length} 张，由此确定为「${result.hand.name}」。`,
      playerId: result.player.id,
      highlight: totalCards < 5 ? undefined : highlight,
      revealedPlayerIds: [...revealed],
    });
  });

  steps.push({
    id: 'compare',
    kind: 'compare',
    title: '牌型强弱排序',
    detail: `按「牌型等级 → 关键牌点数」排序：${ranked
      .map((item, index) => `${index + 1}. ${item.player.name}（${item.hand.name}）`)
      .join('，')}。`,
    revealedPlayerIds: [...revealed],
  });

  const best = ranked[0];
  const coWinners = ranked.filter(item => compareStrength(item.hand, best.hand) === 0);
  const runnerUp = ranked.find(item => compareStrength(item.hand, best.hand) < 0);

  if (coWinners.length > 1) {
    steps.push({
      id: 'decisive',
      kind: 'decisive',
      title: '胜负判定：牌力完全相同',
      detail: `${coWinners.map(item => item.player.name).join(' 与 ')} 的最佳牌型同为「${best.hand.name}」，且五个点数逐一相同，按规则平分底池。`,
      revealedPlayerIds: [...revealed],
    });
  } else if (!runnerUp) {
    steps.push({
      id: 'decisive',
      kind: 'decisive',
      title: '胜负判定：无需比牌',
      detail: `${best.player.name} 是唯一未弃牌的玩家，其他玩家全部弃牌，因此直接赢得底池。`,
      revealedPlayerIds: [...revealed],
    });
  } else if (best.hand.rank !== runnerUp.hand.rank) {
    steps.push({
      id: 'decisive',
      kind: 'decisive',
      title: '胜负关键：牌型等级更高',
      detail: `${best.player.name} 的「${best.hand.name}」在第 ${best.hand.rank + 1} 级，${runnerUp.player.name} 的「${runnerUp.hand.name}」在第 ${runnerUp.hand.rank + 1} 级。等级高者胜出，因此 ${best.player.name} 赢得底池。`,
      revealedPlayerIds: [...revealed],
    });
  } else {
    const decisive = findDecisiveCard(best.hand.cards, runnerUp.hand.cards);
    steps.push({
      id: 'decisive',
      kind: 'decisive',
      title: '胜负关键：同牌型比较点数',
      detail: decisive
        ? `双方同为「${best.hand.name}」，从最大的牌开始逐张比较：第 ${decisive.position} 张 ${best.player.name} 的 ${formatCard(decisive.winCard)} 大于 ${runnerUp.player.name} 的 ${formatCard(decisive.loseCard)}，因此 ${best.player.name} 胜出。`
        : `双方同为「${best.hand.name}」且五个点数完全相同，按规则平分底池。`,
      revealedPlayerIds: [...revealed],
    });
  }

  const winners = results.filter(result => result.isWinner);
  steps.push({
    id: 'payout',
    kind: 'payout',
    title: '底池分配',
    detail: winners.length > 1
      ? `${winners.map(result => result.player.name).join(' 与 ')} 平分 $${totalPot} 底池，每人获得 $${winners[0]?.winAmount ?? 0}。`
      : `${winners[0]?.player.name ?? '赢家'} 赢得全部 $${totalPot} 底池，当前筹码 $${winners[0]?.player.chips ?? 0}。`,
    revealedPlayerIds: [...revealed],
  });

  return { steps, ranked, totalPot };
}
