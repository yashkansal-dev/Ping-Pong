// --- Responsive setup ---
let CANVAS_W = 380;
let CANVAS_H = 760;
let PADDLE_WIDTH = CANVAS_W * 0.28;
let PADDLE_HEIGHT = Math.max(16, CANVAS_H * 0.022);
let BALL_SIZE = Math.max(18, Math.round(CANVAS_H * 0.024));
let PLAYER_Y = CANVAS_H - 25 - PADDLE_HEIGHT;
let OPPONENT_Y = 25;

// --- DOM ---
const canvas = document.getElementById('pong');
const ctx = canvas.getContext('2d');
const playerScoreSpan = document.getElementById('player-score');
const aiScoreSpan = document.getElementById('ai-score');
const playerLabel = document.getElementById('player-label');
const aiLabel = document.getElementById('ai-label');
const messageDiv = document.getElementById('message');
const rallyCountEl = document.getElementById('rally-count');
const overlay = document.getElementById('overlay');
const overlayText = document.getElementById('overlay-text');
const statusPill = document.getElementById('status-pill');
const a11yStatus = document.getElementById('a11y-status');

const startBtn = document.getElementById('start-btn');
const pauseBtn = document.getElementById('pause-btn');
const restartBtn = document.getElementById('restart-btn');
const modeSelect = document.getElementById('mode-select');
const difficultySelect = document.getElementById('difficulty-select');
const targetScoreSelect = document.getElementById('target-score-select');
const soundToggle = document.getElementById('sound-toggle');

// --- Visual/game constants ---
const COLORS = {
  player: '#22d3ee',
  opponent: '#f472b6',
  ball: '#fef08a',
  net: 'rgba(226,232,240,0.7)',
  wall: 'rgba(99,102,241,0.6)',
};

const GAME_STATE = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  ENDED: 'ended',
};

const DIFFICULTY = {
  easy: { aiSpeed: 4.6, jitter: 1.7, spinFactor: 0.18 },
  medium: { aiSpeed: 6, jitter: 1.1, spinFactor: 0.22 },
  hard: { aiSpeed: 7.5, jitter: 0.7, spinFactor: 0.26 },
};

// --- Mutable state ---
let playerX = CANVAS_W / 2 - PADDLE_WIDTH / 2;
let aiX = CANVAS_W / 2 - PADDLE_WIDTH / 2;
let ball = null;
let ballSpeed = 5;

let playerScore = 0;
let aiScore = 0;
let rallyCount = 0;

let gameState = GAME_STATE.IDLE;
let multiplayer = false;
let soundEnabled = true;
let targetScore = 7;
let difficulty = 'medium';

let leftPressed = false;
let rightPressed = false;
let aPressed = false;
let dPressed = false;

let audioContext = null;

// --- Audio ---
function getAudioContext() {
  if (!audioContext) {
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      audioContext = null;
    }
  }
  return audioContext;
}

function createBeep(frequency, duration, volume, type = 'square') {
  return function() {
    if (!soundEnabled) return;
    const ac = getAudioContext();
    if (!ac) return;

    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }

    const oscillator = ac.createOscillator();
    const gain = ac.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = volume;
    oscillator.connect(gain);
    gain.connect(ac.destination);
    oscillator.start();
    oscillator.stop(ac.currentTime + duration);
  };
}

const SFX = {
  paddle: createBeep(200, 0.05, 0.09),
  wall: createBeep(320, 0.04, 0.06, 'triangle'),
  score: createBeep(120, 0.15, 0.1, 'sawtooth'),
  win: createBeep(460, 0.4, 0.13),
};

function playSFX(name) {
  if (SFX[name]) SFX[name]();
}

// --- Utility ---
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function setAnnouncement(text) {
  messageDiv.textContent = text;
  a11yStatus.textContent = text;
}

function setOverlay(text, visible = true) {
  overlayText.textContent = text;
  overlay.style.display = visible ? 'flex' : 'none';
}

function updateStatusPill(text) {
  if (statusPill) statusPill.textContent = text;
}

function refreshScoreboard() {
  playerScoreSpan.textContent = String(playerScore);
  aiScoreSpan.textContent = String(aiScore);
  rallyCountEl.textContent = String(rallyCount);
}

function newBall() {
  const angle = (Math.random() * 0.6 - 0.3) * Math.PI;
  const dir = Math.random() > 0.5 ? 1 : -1;
  const speed = ballSpeed;

  return {
    x: CANVAS_W / 2 - BALL_SIZE / 2,
    y: CANVAS_H / 2 - BALL_SIZE / 2,
    vx: speed * Math.sin(angle),
    vy: dir * speed * Math.cos(angle),
  };
}

function resetBall(centerPaddles = true) {
  ballSpeed = 5 + 0.28 * (playerScore + aiScore);
  ball = newBall();
  rallyCount = 0;
  if (centerPaddles) {
    playerX = CANVAS_W / 2 - PADDLE_WIDTH / 2;
    aiX = CANVAS_W / 2 - PADDLE_WIDTH / 2;
  }
  refreshScoreboard();
}

function resizeCanvas() {
  const wrapper = document.querySelector('#game-container > div');
  const maxW = Math.min(window.innerWidth - 32, 420);
  const w = Math.max(280, maxW);
  const h = Math.round(w * 2);

  canvas.width = w;
  canvas.height = h;
  wrapper.style.width = `${w}px`;
  wrapper.style.height = `${h}px`;

  CANVAS_W = w;
  CANVAS_H = h;
  PADDLE_WIDTH = w * 0.28;
  PADDLE_HEIGHT = Math.max(16, h * 0.022);
  BALL_SIZE = Math.max(14, Math.round(h * 0.024));
  PLAYER_Y = h - 25 - PADDLE_HEIGHT;
  OPPONENT_Y = 25;

  playerX = clamp(playerX, 8, CANVAS_W - PADDLE_WIDTH - 8);
  aiX = clamp(aiX, 8, CANVAS_W - PADDLE_WIDTH - 8);

  if (ball) {
    ball.x = clamp(ball.x, 8, CANVAS_W - BALL_SIZE - 8);
    ball.y = clamp(ball.y, 0, CANVAS_H - BALL_SIZE);
  } else {
    resetBall(true);
  }
}

window.addEventListener('resize', resizeCanvas);

// --- Game flow ---
function applySettingsFromControls() {
  multiplayer = modeSelect.value === 'pvp';
  difficulty = difficultySelect.value;
  targetScore = Number(targetScoreSelect.value);

  aiLabel.textContent = multiplayer ? 'Player 2' : 'Opponent';
  playerLabel.textContent = 'You';
}

function resetMatch() {
  applySettingsFromControls();
  playerScore = 0;
  aiScore = 0;
  ballSpeed = 5;
  gameState = GAME_STATE.IDLE;
  setAnnouncement('Match reset. Tap Start when ready.');
  setOverlay('Tap Start to Play', true);
  updateStatusPill('Ready');
  pauseBtn.textContent = 'Pause';
  resetBall(true);
}

function startOrResume() {
  applySettingsFromControls();
  if (gameState === GAME_STATE.ENDED) {
    resetMatch();
  }

  if (gameState === GAME_STATE.IDLE || gameState === GAME_STATE.PAUSED) {
    gameState = GAME_STATE.RUNNING;
    setOverlay('', false);
    setAnnouncement(multiplayer ? '2 Players mode live!' : `AI mode: ${difficulty.toUpperCase()}`);
    updateStatusPill('Live');
    pauseBtn.textContent = 'Pause';
    getAudioContext();
  }
}

function togglePause() {
  if (gameState === GAME_STATE.RUNNING) {
    gameState = GAME_STATE.PAUSED;
    setOverlay('Paused', true);
    setAnnouncement('Game paused. Hit Pause again or Start to resume.');
    updateStatusPill('Paused');
    pauseBtn.textContent = 'Resume';
    return;
  }

  if (gameState === GAME_STATE.PAUSED) {
    gameState = GAME_STATE.RUNNING;
    setOverlay('', false);
    setAnnouncement('Back in action!');
    updateStatusPill('Live');
    pauseBtn.textContent = 'Pause';
  }
}

function endMatch(playerWon) {
  gameState = GAME_STATE.ENDED;
  setOverlay(playerWon ? 'You Win! 🏆' : (multiplayer ? 'Player 2 Wins! 🏆' : 'AI Wins! 🤖'), true);
  setAnnouncement(playerWon ? 'Champion! Press Restart for rematch.' : 'Good game! Press Restart for rematch.');
  updateStatusPill('Finished');
  playSFX('win');
}

function checkWin() {
  if (playerScore >= targetScore) {
    endMatch(true);
    return true;
  }
  if (aiScore >= targetScore) {
    endMatch(false);
    return true;
  }
  return false;
}

// --- Rendering ---
function drawNet() {
  ctx.save();
  ctx.setLineDash([10, 18]);
  ctx.strokeStyle = COLORS.net;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H / 2);
  ctx.lineTo(CANVAS_W, CANVAS_H / 2);
  ctx.stroke();
  ctx.restore();
}

function drawWalls() {
  ctx.save();
  ctx.fillStyle = COLORS.wall;
  ctx.fillRect(0, 0, 8, CANVAS_H);
  ctx.fillRect(CANVAS_W - 8, 0, 8, CANVAS_H);
  ctx.restore();
}

function drawPaddle(x, y, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;

  ctx.beginPath();
  ctx.moveTo(x + 12, y);
  ctx.arcTo(x, y, x, y + PADDLE_HEIGHT, 12);
  ctx.arcTo(x, y + PADDLE_HEIGHT, x + PADDLE_WIDTH, y + PADDLE_HEIGHT, 12);
  ctx.arcTo(x + PADDLE_WIDTH, y + PADDLE_HEIGHT, x + PADDLE_WIDTH, y, 12);
  ctx.arcTo(x + PADDLE_WIDTH, y, x, y, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBall(x, y) {
  const cx = x + BALL_SIZE / 2;
  const cy = y + BALL_SIZE / 2;
  const r = BALL_SIZE / 2;

  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#fffbe8');
  grad.addColorStop(1, COLORS.ball);

  ctx.save();
  ctx.shadowColor = COLORS.ball;
  ctx.shadowBlur = 24;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, '#171b2d');
  bg.addColorStop(1, '#0f1220');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  drawWalls();
  drawNet();
  drawPaddle(playerX, PLAYER_Y, COLORS.player);
  drawPaddle(aiX, OPPONENT_Y, multiplayer ? '#a5b4fc' : COLORS.opponent);
  if (ball) drawBall(ball.x, ball.y);
}

// --- Gameplay update ---
function movePlayerFromKeyboard() {
  if (aPressed) playerX -= 8;
  if (dPressed) playerX += 8;
  playerX = clamp(playerX, 8, CANVAS_W - PADDLE_WIDTH - 8);
}

function moveOpponent() {
  if (multiplayer) {
    if (leftPressed) aiX -= 8;
    if (rightPressed) aiX += 8;
    aiX = clamp(aiX, 8, CANVAS_W - PADDLE_WIDTH - 8);
    return;
  }

  const profile = DIFFICULTY[difficulty] ?? DIFFICULTY.medium;
  const center = aiX + PADDLE_WIDTH / 2;
  const target = ball.x + BALL_SIZE / 2;
  const delta = target - center;

  aiX += Math.sign(delta) * Math.min(profile.aiSpeed, Math.abs(delta));
  aiX += (Math.random() - 0.5) * profile.jitter;
  aiX = clamp(aiX, 8, CANVAS_W - PADDLE_WIDTH - 8);
}

function handlePaddleCollision(paddleX, paddleY, isTopPaddle) {
  const overlapsX = ball.x + BALL_SIZE > paddleX && ball.x < paddleX + PADDLE_WIDTH;
  if (!overlapsX) return false;

  const hitPos = (ball.x + BALL_SIZE / 2) - (paddleX + PADDLE_WIDTH / 2);
  const profile = DIFFICULTY[difficulty] ?? DIFFICULTY.medium;

  if (isTopPaddle) {
    ball.vy = Math.abs(ball.vy) + 0.45;
    ball.y = paddleY + PADDLE_HEIGHT;
  } else {
    ball.vy = -Math.abs(ball.vy) - 0.45;
    ball.y = paddleY - BALL_SIZE;
  }

  ball.vx += hitPos * profile.spinFactor;
  ball.vx = clamp(ball.vx, -12, 12);
  ballSpeed = Math.min(15, Math.abs(ball.vy));
  rallyCount += 1;
  refreshScoreboard();
  playSFX('paddle');
  return true;
}

function update() {
  movePlayerFromKeyboard();
  moveOpponent();

  if (gameState !== GAME_STATE.RUNNING) return;

  ball.x += ball.vx;
  ball.y += ball.vy;

  if (ball.x <= 8 || ball.x + BALL_SIZE >= CANVAS_W - 8) {
    ball.vx *= -1;
    ball.x = clamp(ball.x, 8, CANVAS_W - BALL_SIZE - 8);
    playSFX('wall');
  }

  const hitBottom = ball.y + BALL_SIZE >= PLAYER_Y && ball.y <= PLAYER_Y + PADDLE_HEIGHT;
  if (hitBottom) {
    handlePaddleCollision(playerX, PLAYER_Y, false);
  }

  const hitTop = ball.y <= OPPONENT_Y + PADDLE_HEIGHT && ball.y + BALL_SIZE >= OPPONENT_Y;
  if (hitTop) {
    handlePaddleCollision(aiX, OPPONENT_Y, true);
  }

  if (ball.y < 0) {
    playerScore += 1;
    playSFX('score');
    refreshScoreboard();
    if (!checkWin()) {
      setAnnouncement('Point for you!');
      resetBall(false);
      setOverlay('Next Rally', true);
      gameState = GAME_STATE.PAUSED;
      updateStatusPill('Paused');
      pauseBtn.textContent = 'Resume';
    }
  }

  if (ball.y > CANVAS_H) {
    aiScore += 1;
    playSFX('score');
    refreshScoreboard();
    if (!checkWin()) {
      setAnnouncement(multiplayer ? 'Point for Player 2!' : 'Point for opponent!');
      resetBall(false);
      setOverlay('Next Rally', true);
      gameState = GAME_STATE.PAUSED;
      updateStatusPill('Paused');
      pauseBtn.textContent = 'Resume';
    }
  }
}

function gameLoop() {
  update();
  render();
  requestAnimationFrame(gameLoop);
}

// --- Input ---
function handlePointer(clientX) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  playerX = clamp(x - PADDLE_WIDTH / 2, 8, CANVAS_W - PADDLE_WIDTH - 8);
}

canvas.addEventListener('mousemove', (e) => {
  handlePointer(e.clientX);
});

canvas.addEventListener('touchmove', (e) => {
  if (e.touches.length > 0) {
    handlePointer(e.touches[0].clientX);
    e.preventDefault();
  }
}, { passive: false });

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') leftPressed = true;
  if (e.key === 'ArrowRight') rightPressed = true;
  if (e.key.toLowerCase() === 'a') aPressed = true;
  if (e.key.toLowerCase() === 'd') dPressed = true;

  if (e.code === 'Space') {
    e.preventDefault();
    if (gameState === GAME_STATE.RUNNING || gameState === GAME_STATE.PAUSED) {
      togglePause();
    } else {
      startOrResume();
    }
  }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft') leftPressed = false;
  if (e.key === 'ArrowRight') rightPressed = false;
  if (e.key.toLowerCase() === 'a') aPressed = false;
  if (e.key.toLowerCase() === 'd') dPressed = false;
});

// --- UI controls ---
startBtn.addEventListener('click', startOrResume);
pauseBtn.addEventListener('click', togglePause);
restartBtn.addEventListener('click', resetMatch);

modeSelect.addEventListener('change', () => {
  applySettingsFromControls();
  resetMatch();
});

difficultySelect.addEventListener('change', () => {
  applySettingsFromControls();
  setAnnouncement(`Difficulty set to ${difficulty.toUpperCase()}.`);
  if (!multiplayer) {
    resetMatch();
  }
});

targetScoreSelect.addEventListener('change', () => {
  applySettingsFromControls();
  resetMatch();
});

soundToggle.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  soundToggle.textContent = soundEnabled ? 'On' : 'Off';
  soundToggle.setAttribute('aria-pressed', String(soundEnabled));
  setAnnouncement(soundEnabled ? 'Sound enabled.' : 'Sound muted.');
});

// --- Init ---
resizeCanvas();
applySettingsFromControls();
resetMatch();
gameLoop();