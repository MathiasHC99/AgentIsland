// Uppercase pieces are white. Square zero is a8.
function newBoard() {
  return [...('rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR')];
}

function side(piece) {
  if (piece === '.') return null;
  return piece === piece.toUpperCase() ? 'White' : 'Black';
}

function reaches(board, from, to) {
  if (from === to) return false;
  const piece = board[from];
  const dx = to % 8 - from % 8;
  const dy = Math.floor(to / 8) - Math.floor(from / 8);
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  const diagonal = x === y;
  const straight = x === 0 || y === 0;
  switch (piece.toLowerCase()) {
    case 'p': {
      const direction = piece === 'P' ? -1 : 1;
      if (x === 1) return dy === direction && board[to] !== '.';
      if (x || board[to] !== '.') return false;
      const start = piece === 'P' ? 6 : 1;
      return dy === direction || (Math.floor(from / 8) === start &&
        dy === 2 * direction && board[from + direction * 8] === '.');
    }
    case 'k': return Math.max(x, y) === 1;
    case 'n': return x * y === 2;
    case 'r': if (!straight) return false; break;
    case 'b': if (!diagonal) return false; break;
    case 'q': if (!straight && !diagonal) return false; break;
    default: return false;
  }
  const step = Math.sign(dx) + 8 * Math.sign(dy);
  for (let square = from + step; square !== to; square += step) {
    if (board[square] !== '.') return false;
  }
  return true;
}

function inCheck(board, turn) {
  const king = board.indexOf(turn === 'White' ? 'K' : 'k');
  return board.some((piece, index) => piece !== '.' && side(piece) !== turn && reaches(board, index, king));
}

function afterMove(board, from, to) {
  const next = board.slice();
  next[to] = board[from];
  next[from] = '.';
  if (next[to] === 'P' && to < 8) next[to] = 'Q';
  if (next[to] === 'p' && to >= 56) next[to] = 'q';
  return next;
}

function legalMoves(board, from, turn) {
  if (side(board[from]) !== turn) return [];
  const moves = [];
  for (let to = 0; to < 64; to++) {
    if (side(board[to]) === turn || board[to].toLowerCase() === 'k') continue;
    if (reaches(board, from, to) && !inCheck(afterMove(board, from, to), turn)) moves.push(to);
  }
  return moves;
}
