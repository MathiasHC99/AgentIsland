const boardElement = document.querySelector('#board');
const undo = document.querySelector('#undo');
const names = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };
const symbols = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' };
const historyOfMoves = [];
let board = newBoard();
let selected = null;
let targets = [];

function turn() {
  return historyOfMoves.length % 2 ? 'Black' : 'White';
}

function select(index) {
  if (targets.includes(index)) {
    historyOfMoves.push({ board, from: selected, to: index });
    board = afterMove(board, selected, index);
    selected = null;
  } else {
    selected = selected !== index && side(board[index]) === turn() ? index : null;
  }
  render();
}

function coordinate(text, className) {
  const label = document.createElement('small');
  label.className = className;
  label.textContent = text;
  return label;
}

const squares = board.map((_, index) => {
  const button = document.createElement('button');
  button.addEventListener('click', () => select(index));
  boardElement.append(button);
  return button;
});

function render() {
  const player = turn();
  const checked = inCheck(board, player);
  const ended = !board.some((_, i) => legalMoves(board, i, player).length);
  const last = historyOfMoves.at(-1);
  targets = selected === null ? [] : legalMoves(board, selected, player);
  undo.disabled = !last;
  let status = player + ' to move' + (checked ? ' · Check' : '');
  if (ended) {
    const winner = player === 'White' ? 'Black' : 'White';
    status = checked ? 'Checkmate · ' + winner + ' wins' : 'Stalemate';
  }
  document.querySelector('#turn').textContent = status;
document.querySelector('#move-count').textContent = 'Moves: ' + historyOfMoves.length;
  squares.forEach((button, index) => {
    const file = 'abcdefgh'[index % 8];
    const rank = 8 - Math.floor(index / 8);
    const piece = board[index];
    const type = piece.toLowerCase();
    const owner = side(piece);
    const target = targets.includes(index);
    button.className = (index % 8 + rank) % 2 ? 'dark' : '';
    button.classList.toggle('white', owner === 'White');
    button.classList.toggle('last', last?.from === index || last?.to === index);
    button.classList.toggle('selected', selected === index);
    button.classList.toggle('target', target);
    button.classList.toggle('capture', target && !!owner);
    button.textContent = owner ? symbols[type] + '\uFE0E' : '';
    if (file === 'a') button.append(coordinate(rank, 'rank'));
    if (rank === 1) button.append(coordinate(file, 'file'));
    const description = owner ? owner + ' ' + names[type] : 'empty';
    button.setAttribute('aria-label', file + rank + ', ' + description + (target ? ', legal move' : ''));
    button.setAttribute('aria-pressed', selected === index);
  });
}

undo.onclick = () => {
  board = historyOfMoves.pop().board;
  selected = null;
  render();
};
document.querySelector('#restart').onclick = () => {
  historyOfMoves.length = 0;
  board = newBoard();
  selected = null;
  render();
};
render();
