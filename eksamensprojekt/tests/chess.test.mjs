import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../factory projects/chess/' + name + '.js', import.meta.url), 'utf8');
const rules = {};
runInNewContext(source('rules'), rules);
const { newBoard, legalMoves, afterMove, inCheck } = rules;

test('standard starting position offers 20 moves and only the active colour can move', () => {
  const board = newBoard();
  assert.equal(board.join(''), 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR');
  for (const turn of ['White', 'Black']) {
    assert.equal(board.flatMap((_, i) => legalMoves(board, i, turn)).length, 20);
  }
  assert.deepEqual([...legalMoves(board, 52, 'White')], [36, 44]);
  assert.equal(legalMoves(board, 52, 'Black').length, 0);
  assert.deepEqual([...legalMoves(board, 62, 'White')], [45, 47]);
});

test('pawns capture diagonally and cannot jump a blocker', () => {
  const board = newBoard();
  board[44] = 'n';
  board[43] = 'p';
  assert.deepEqual([...legalMoves(board, 52, 'White')], [43]);
  assert.equal(afterMove(board, 52, 43)[43], 'P');
  assert.equal(board[43], 'p');
});

test('a pinned rook cannot expose its king and can capture the attacking rook', () => {
  const board = Array(64).fill('.');
  board[0] = 'k';
  board[4] = 'r';
  board[52] = 'R';
  board[60] = 'K';
  const moves = legalMoves(board, 52, 'White');
  assert.ok(moves.includes(4));
  assert.ok(!moves.includes(51));
  assert.equal(inCheck(board, 'White'), false);
});

test('clicking through Fool’s Mate, undo and restart updates the board and turn', () => {
  const squares = [];
  const elements = { '#move-count': {}, '#board': { append: button => squares.push(button) }, '#turn': {}, '#undo': {}, '#restart': {} };
  const document = {
    querySelector: key => elements[key],
    createElement: () => ({
      classList: { toggle() {} }, append() {},
      addEventListener(event, handler) { this[event] = handler; },
      setAttribute(key, value) { this[key] = value; },
    }),
  };
  runInNewContext(source('rules') + '\n' + source('board'), { document });
  assert.equal(squares.length, 64);
  for (const index of [53, 45, 12, 28, 54, 38, 3, 39]) squares[index].click();
  assert.equal(elements['#turn'].textContent, 'Checkmate · Black wins');
  elements['#undo'].onclick();
  assert.equal(elements['#turn'].textContent, 'Black to move');
  assert.equal(squares[3]['aria-label'], 'd8, Black queen');
  elements['#restart'].onclick();
  assert.equal(elements['#turn'].textContent, 'White to move');
  assert.equal(elements['#undo'].disabled, true);
});
