const WebSocket = require('ws');
const readline = require('readline');
const TetrisGame = require('./game.js');
const keypress = require('keypress');
const chalk = require('chalk');
const windowSize = require('window-size');

// Terminal interface setup
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

// Make stdin emit keypress events
keypress(process.stdin);
process.stdin.setRawMode(true);
process.stdin.resume();

let ws = null;
let game = null;
let playerName = '';
let roomCode = '';
let playerId = '';
let isMultiplayer = false;
let isCreator = false;
let terminalWidth = 80;
let terminalHeight = 24;
let gameOverState = {
  isGameOver: false,
  winner: null,
  players: []
};
let allPlayers = [];
let roomStatus = 'waiting'; // waiting, playing, finished

// Function to get terminal dimensions
function getTerminalSize() {
  const size = windowSize.get();
  if (size) {
    terminalWidth = size.width;
    terminalHeight = size.height;
  }
  return { width: terminalWidth, height: terminalHeight };
}

// Display functions
function clearScreen() {
  process.stdout.write('\x1B[2J\x1B[0f');
}

function displayMenu() {
  clearScreen();
  const { width } = getTerminalSize();
  const menuWidth = Math.min(40, width - 4);
  
  console.log(chalk.yellow('╔' + '═'.repeat(menuWidth) + '╗'));
  console.log(chalk.yellow('║') + chalk.cyan(' TERMINAL TETRIS ') + 
              chalk.yellow('║').padStart(menuWidth - 18));
  console.log(chalk.yellow('╠' + '═'.repeat(menuWidth) + '╣'));
  console.log(chalk.yellow('║ ') + chalk.white('1. Solo Play') + 
              chalk.yellow('║').padStart(menuWidth - 13));
  console.log(chalk.yellow('║ ') + chalk.white('2. Create Multiplayer Room') + 
              chalk.yellow('║').padStart(menuWidth - 28));
  console.log(chalk.yellow('║ ') + chalk.white('3. Join Multiplayer Room') + 
              chalk.yellow('║').padStart(menuWidth - 26));
  console.log(chalk.yellow('║ ') + chalk.white('4. Play with Random') +   // NEW
              chalk.yellow('║').padStart(menuWidth - 21));
  console.log(chalk.yellow('║ ') + chalk.white('5. Exit') + 
              chalk.yellow('║').padStart(menuWidth - 9));
  console.log(chalk.yellow('╚' + '═'.repeat(menuWidth) + '╝'));
  console.log(chalk.cyan('\nSelect an option:'));
}

function displayRoomScreen() {
  clearScreen();
  const { width } = getTerminalSize();
  const screenWidth = Math.min(50, width - 4);
  
  console.log(chalk.yellow('╔' + '═'.repeat(screenWidth) + '╗'));
  console.log(chalk.yellow('║') + chalk.cyan(' MULTIPLAYER ROOM ') + 
              chalk.yellow('║').padStart(screenWidth - 19));
  console.log(chalk.yellow('╠' + '═'.repeat(screenWidth) + '╣'));
  console.log(chalk.yellow('║ ') + chalk.white(`Room Code: ${chalk.green(roomCode)}`) + 
              chalk.yellow('║').padStart(screenWidth - roomCode.length - 13));
  console.log(chalk.yellow('║ ') + chalk.white(`Player: ${chalk.green(playerName)}`) + 
              chalk.yellow('║').padStart(screenWidth - playerName.length - 11));
  console.log(chalk.yellow('║ ') + chalk.white(`Status: ${chalk.blue(roomStatus.toUpperCase())}`) + 
              chalk.yellow('║').padStart(screenWidth - roomStatus.length - 11));
  console.log(chalk.yellow('╠' + '═'.repeat(screenWidth) + '╣'));
  
  console.log(chalk.yellow('║ ') + chalk.cyan('PLAYERS:') + 
              chalk.yellow('║').padStart(screenWidth - 9));
  console.log(chalk.yellow('╠' + '─'.repeat(screenWidth) + '╣'));
  
  allPlayers.forEach(player => {
    const isCurrentPlayer = player.id === playerId;
    const playerText = `${player.name} ${player.isCreator ? '(Creator)' : ''}`;
    const playerColor = isCurrentPlayer ? chalk.green : chalk.white;
    
    console.log(chalk.yellow('║ ') + playerColor(playerText) + 
                chalk.yellow('║').padStart(screenWidth - playerText.length - 2));
  });
  
  console.log(chalk.yellow('╠' + '─'.repeat(screenWidth) + '╣'));
  
  if (isCreator && roomStatus === 'waiting') {
    console.log(chalk.yellow('║ ') + chalk.cyan('Press S to start game') + 
                chalk.yellow('║').padStart(screenWidth - 21));
  } else if (roomStatus === 'waiting') {
    console.log(chalk.yellow('║ ') + chalk.cyan('Waiting for creator to start game...') + 
                chalk.yellow('║').padStart(screenWidth - 36));
  } else if (roomStatus === 'playing') {
    console.log(chalk.yellow('║ ') + chalk.cyan('Game in progress...') + 
                chalk.yellow('║').padStart(screenWidth - 21));
  }
  
  console.log(chalk.yellow('║ ') + chalk.cyan('Press Q to quit') + 
              chalk.yellow('║').padStart(screenWidth - 17));
  console.log(chalk.yellow('╚' + '═'.repeat(screenWidth) + '╝'));
}

function displayGame() {
  clearScreen();
  const { width, height } = getTerminalSize();

  if (isMultiplayer) {
    console.log(chalk.yellow(`Room: ${roomCode} | Player: ${playerName} | Status: ${roomStatus}`));
    console.log(chalk.yellow('═'.repeat(Math.min(60, width - 4))));
  }

  if (gameOverState.isGameOver) {
    displayGameOverScreen();
    return;
  }

  if (game) {
    const state = game.getState();

    // Adjust layout based on terminal width
    if (width >= 80) {
      // Wide layout: leaderboard on left, game in middle, next piece on right
      const leaderboardWidth = Math.min(30, Math.floor(width / 4));
      const gameWidth = 22; // Fixed width for game board (10 cells + borders)
      const infoWidth = Math.min(20, Math.floor(width / 4));

      // Display header row with titles
      process.stdout.write(chalk.yellow('╔' + '═'.repeat(leaderboardWidth) + '╗').padEnd(leaderboardWidth + 2));
      process.stdout.write(chalk.yellow('╔' + '═'.repeat(gameWidth) + '╗').padEnd(gameWidth + 2));
      process.stdout.write(chalk.yellow('╔' + '═'.repeat(infoWidth) + '╗\n'));

      process.stdout.write(chalk.yellow('║') + chalk.cyan(' LEADERBOARD ') +
                          chalk.yellow('║').padStart(leaderboardWidth - 14));
      process.stdout.write(chalk.yellow('║') + chalk.cyan(' GAME BOARD ') +
                          chalk.yellow('║').padStart(gameWidth - 13));
      process.stdout.write(chalk.yellow('║') + chalk.cyan(' INFO ') +
                          chalk.yellow('║').padStart(infoWidth - 7) + '\n');

      process.stdout.write(chalk.yellow('╠' + '═'.repeat(leaderboardWidth) + '╣').padEnd(leaderboardWidth + 2));
      process.stdout.write(chalk.yellow('╠' + '═'.repeat(gameWidth) + '╣').padEnd(gameWidth + 2));
      process.stdout.write(chalk.yellow('╠' + '═'.repeat(infoWidth) + '╣\n'));

      // Loop through each row of the display
      const displayGrid = game.renderGrid();
      const maxLeaderboardRows = Math.min(20, height - 10);
      const infoLines = [
        chalk.cyan('Controls:'),
        chalk.white('A/D: Move'),
        chalk.white('W: Rotate'),
        chalk.white('S: Soft Drop'),
        chalk.white('Space: Hard Drop'),
        chalk.white('P: Pause'),
        chalk.white('Q: Quit'),
      ];

      for (let i = 0; i < Math.max(displayGrid.length, maxLeaderboardRows); i++) {
        // Left column (Leaderboard)
        process.stdout.write(chalk.yellow('║'));
        if (isMultiplayer && allPlayers.length > 1) {
          const sortedPlayers = [...allPlayers].sort((a, b) => b.score - a.score);
          if (i < sortedPlayers.length) {
            const player = sortedPlayers[i];
            const isCurrentPlayer = player.id === playerId;
            const rank = i + 1;
            const rankSymbol = rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : `${rank}. `;
            let playerText = `${rankSymbol}${player.name}: ${player.score}`;
            if (playerText.length > leaderboardWidth - 4) {
              playerText = playerText.substring(0, leaderboardWidth - 7) + '...';
            }
            const playerColor = isCurrentPlayer ? chalk.green : chalk.white;
            process.stdout.write(' ' + playerColor(playerText) + chalk.yellow('║').padStart(leaderboardWidth - playerText.length));
          } else {
            process.stdout.write(' '.repeat(leaderboardWidth) + chalk.yellow('║'));
          }
        } else {
          process.stdout.write(' '.repeat(leaderboardWidth) + chalk.yellow('║'));
        }

        // Middle column (Game Board & Info)
        if (i < displayGrid.length) {
          // Render game grid row
          let line = chalk.yellow('║');
          for (let col = 0; col < displayGrid[i].length; col++) {
            const cell = displayGrid[i][col];
            line += cell === 0 ? '  ' : game.getColor(cell)('██');
          }
          line += chalk.yellow('║');
          process.stdout.write(line.padEnd(gameWidth + 2, ' '));
        } else if (i === displayGrid.length + 1) {
          process.stdout.write(chalk.yellow('║ ') + chalk.cyan(`Score: ${state.score}`).padEnd(gameWidth - 2) + chalk.yellow('║'));
        } else if (i === displayGrid.length + 2) {
          process.stdout.write(chalk.yellow('║ ') + chalk.cyan(`Lines: ${state.lines}`).padEnd(gameWidth - 2) + chalk.yellow('║'));
        } else if (i === displayGrid.length + 3) {
          process.stdout.write(chalk.yellow('║ ') + chalk.cyan(`Level: ${state.level}`).padEnd(gameWidth - 2) + chalk.yellow('║'));
        } else if (i === displayGrid.length + 5) {
          process.stdout.write(chalk.yellow('║ ') + chalk.cyan('Next:').padEnd(gameWidth - 2) + chalk.yellow('║'));
        } else if (i >= displayGrid.length + 6 && i < displayGrid.length + 10) {
          const nextPiece = game.renderNextPiece();
          const pieceRow = i - (displayGrid.length + 6);
          let pieceLine = ' ';
          if (pieceRow < nextPiece.length) {
            for (let col = 0; col < nextPiece[pieceRow].length; col++) {
              const cell = nextPiece[pieceRow][col];
              pieceLine += cell === 0 ? '  ' : game.getColor(cell)('██');
            }
          }
          process.stdout.write(chalk.yellow('║ ') + pieceLine.padEnd(gameWidth - 2) + chalk.yellow('║'));
        } else {
          process.stdout.write(chalk.yellow('║' + ' '.repeat(gameWidth) + '║'));
        }

        // Right column (Info)
        if (i < infoLines.length) {
          const infoText = infoLines[i];
          const padding = infoWidth - infoText.length - 2;
          process.stdout.write(chalk.yellow('║ ') + infoText + chalk.yellow('║').padStart(padding) + '\n');
        } else {
          process.stdout.write(chalk.yellow('║' + ' '.repeat(infoWidth) + '║\n'));
        }
      }

      // Display footer row
      process.stdout.write(chalk.yellow('╚' + '═'.repeat(leaderboardWidth) + '╝').padEnd(leaderboardWidth + 2));
      process.stdout.write(chalk.yellow('╚' + '═'.repeat(gameWidth) + '╝').padEnd(gameWidth + 2));
      process.stdout.write(chalk.yellow('╚' + '═'.repeat(infoWidth) + '╝\n'));

    } else {
      // Narrow layout: everything stacked vertically
      console.log(chalk.cyan(`Score: ${state.score} | Lines: ${state.lines} | Level: ${state.level}`));

      // Display compact leaderboard for narrow screens
      if (isMultiplayer && allPlayers.length > 1) {
        console.log(chalk.yellow('─'.repeat(Math.min(40, width - 4))));
        console.log(chalk.cyan('Leaderboard:'));

        const sortedPlayers = [...allPlayers].sort((a, b) => b.score - a.score);
        sortedPlayers.forEach((player, index) => {
          const isCurrentPlayer = player.id === playerId;
          const rank = index + 1;
          const rankSymbol = rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : `${rank}. `;

          const playerColor = isCurrentPlayer ? chalk.green : chalk.white;
          console.log(playerColor(`${rankSymbol}${player.name}: ${player.score} pts`));
        });

        console.log(chalk.yellow('─'.repeat(Math.min(40, width - 4))));
      }

      console.log(chalk.cyan('Next piece:'));
      displayPiece(game.renderNextPiece(), 4);
      console.log('');
      displayGrid(game.renderGrid());

      console.log(chalk.gray('\nControls: A/D to move, W to rotate, S to soft drop, space to hard drop'));
      console.log(chalk.gray('P to pause, Q to quit'));
    }
  }
}

function displayGridInline(grid, maxWidth = 44) {
  const gridWidth = 22;
  const startCol = Math.max(0, Math.floor((grid[0].length - gridWidth) / 2));
  const endCol = startCol + gridWidth;

  for (let row = 0; row < grid.length; row++) {
    let line = chalk.yellow('║'); // Start border

    // Grid cells
    for (let col = startCol; col < endCol; col++) {
      const cell = grid[row][col];
      line += cell === 0 ? ' ' : game.getColor(cell)('█');
    }

    line += chalk.yellow('║'); // End border

    // Fill remaining width (if any)
    const filler = maxWidth - gridWidth - 2; // borders counted
    process.stdout.write(line + ' '.repeat(filler));

    // Always move to new line after each row
    process.stdout.write('\n');
  }
}

function displayGrid(grid) {
  const gridWidth = 10; // Fixed width for Tetris grid
  const startCol = Math.max(0, Math.floor((grid[0].length - gridWidth) / 2));
  const endCol = startCol + gridWidth;
  
  console.log(chalk.white('╔' + '═'.repeat(gridWidth) + '╗'));
  for (let row = 0; row < grid.length; row++) {
    let line = chalk.white('║');
    for (let col = startCol; col < endCol; col++) {
      const cell = grid[row][col];
      if (cell === 0) {
        line += ' ';
      } else {
        line += game.getColor(cell)('█');
      }
    }
    line += chalk.white('║');
    console.log(line);
  }
  console.log(chalk.white('╚' + '═'.repeat(gridWidth) + '╝'));
}

function displayGameOverScreen() {
  const { width } = getTerminalSize();
  const screenWidth = Math.min(50, width - 4);
  
  console.log(chalk.red('╔' + '═'.repeat(screenWidth) + '╗'));
  console.log(chalk.red('║') + chalk.yellowBright(' GAME OVER ') + 
              chalk.red('║').padStart(screenWidth - 11));
  console.log(chalk.red('╠' + '═'.repeat(screenWidth) + '╣'));
  
  // Display results
  if (gameOverState.winner === playerId) {
    console.log(chalk.red('║ ') + chalk.greenBright('YOU WIN!') + 
                chalk.red('║').padStart(screenWidth - 10));
  } else if (gameOverState.winner) {
    const winner = gameOverState.players.find(p => p.id === gameOverState.winner);
    console.log(chalk.red('║ ') + chalk.yellow(`${winner.name} WINS!`) + 
                chalk.red('║').padStart(screenWidth - winner.name.length - 8));
  } else {
    console.log(chalk.red('║ ') + chalk.yellow('GAME OVER') + 
                chalk.red('║').padStart(screenWidth - 11));
  }
  
  console.log(chalk.red('╠' + '─'.repeat(screenWidth) + '╣'));
  
  // Display scores
  console.log(chalk.red('║ ') + chalk.cyan('FINAL SCORES:') + 
              chalk.red('║').padStart(screenWidth - 15));
  console.log(chalk.red('╠' + '─'.repeat(screenWidth) + '╣'));
  
  // Sort players by score
  const sortedPlayers = [...gameOverState.players].sort((a, b) => b.score - a.score);
  
  sortedPlayers.forEach((player, index) => {
    const isCurrentPlayer = player.id === playerId;
    const rank = index + 1;
    const rankSymbol = rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : `${rank}. `;
    
    const playerText = `${rankSymbol}${player.name}: ${player.score} pts, ${player.lines} lines`;
    const playerColor = isCurrentPlayer ? chalk.green : chalk.white;
    const padding = screenWidth - playerText.length - 2;
    
    console.log(chalk.red('║ ') + playerColor(playerText) + 
                chalk.red('║').padStart(padding));
  });
  
  console.log(chalk.red('╠' + '─'.repeat(screenWidth) + '╣'));
  
  if (isMultiplayer) {
    if (isCreator) {
      console.log(chalk.red('║ ') + chalk.cyan('Press R to restart or Q to quit') + 
                  chalk.red('║').padStart(screenWidth - 31));
    } else {
      console.log(chalk.red('║ ') + chalk.cyan('Press Q to quit') + 
                  chalk.red('║').padStart(screenWidth - 16));
    }
  } else {
    console.log(chalk.red('║ ') + chalk.cyan('Press any key to return to menu') + 
                chalk.red('║').padStart(screenWidth - 33));
  }
  
  console.log(chalk.red('╚' + '═'.repeat(screenWidth) + '╝'));
}

function displayPiece(shape, maxSize = 4) {
  const displaySize = Math.min(shape.length, maxSize);
  const startRow = Math.max(0, Math.floor((shape.length - displaySize) / 2));
  const endRow = startRow + displaySize;
  
  for (let row = startRow; row < endRow; row++) {
    let line = ' ';
    for (let col = 0; col < shape[row].length; col++) {
      const cell = shape[row][col];
      if (cell === 0) {
        line += ' ';
      } else {
        line += game.getColor(cell)('█');
      }
    }
    console.log(line);
  }
}

function askQuestion(question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer);
    });
  });
}

function setupGameControls() {
  process.stdin.on('keypress', (ch, key) => {
    if (roomStatus === 'waiting' && isMultiplayer) {
      if (key && key.name === 's' && isCreator) {
        // Start game
        ws.send(JSON.stringify({
          type: 'start_game'
        }));
      } else if (key && key.name === 'q') {
        if (ws) {
          ws.close();
        }
        process.exit();
      }
      return;
    }
    
    if (gameOverState.isGameOver) {
      if (key && key.name === 'r' && isMultiplayer && isCreator) {
        // Restart game in multiplayer mode
        ws.send(JSON.stringify({
          type: 'restart_game'
        }));
        gameOverState.isGameOver = false;
        displayGame();
      } else if (key && key.name === 'q') {
        if (isMultiplayer && ws) {
          ws.close();
        }
        process.exit();
      } else if (!isMultiplayer) {
        // Return to menu for single player
        gameOverState.isGameOver = false;
        displayMenu();
      }
      return;
    }
    
    if (!game || game.gameOver) return;
    
    if (key) {
      switch (key.name) {
        case 'a':
          game.moveLeft();
          break;
        case 'd':
          game.moveRight();
          break;
        case 'w':
          game.rotatePiece();
          break;
        case 's':
          game.moveDown();
          break;
        case 'space':
          game.drop();
          break;
        case 'p':
          if (game.fallInterval) {
            game.pause();
            console.log(chalk.yellow('Game paused. Press any key to continue...'));
          } else {
            game.resume();
            displayGame();
          }
          break;
        case 'q':
          if (isMultiplayer && ws) {
            ws.close();
          }
          process.exit();
          break;
        case 'c':
          if (key.ctrl) {
            process.exit();
          }
          break;
      }
      
      if (key.name !== 'p') {
        displayGame();
      }
    }
  });
}

// Handle terminal resize
process.stdout.on('resize', () => {
  if (game) {
    displayGame();
  } else if (isMultiplayer && roomStatus === 'waiting') {
    displayRoomScreen();
  } else {
    displayMenu();
  }
});

async function startSoloGame() {
  isMultiplayer = false;
  playerName = await askQuestion(chalk.cyan('Enter your name: '));
  allPlayers = [{
    id: 'solo',
    name: playerName,
    score: 0,
    lines: 0,
    level: 1,
    gameOver: false,
    isCreator: true
  }];
  
  game = new TetrisGame(false, null, (score, lines, level) => {
    gameOverState = {
      isGameOver: true,
      winner: 'solo',
      players: [{
        id: 'solo',
        name: playerName,
        score: score,
        lines: lines,
        level: level,
        gameOver: true,
        isCreator: true
      }]
    };
    displayGame();
  });
  
  displayGame();
  game.start();
}

async function createMultiplayerRoom() {
  isMultiplayer = true;
  playerName = await askQuestion(chalk.cyan('Enter your name: '));
  
  ws = new WebSocket('ws://localhost:8080');
  setupWebSocketHandlers();
  
  ws.on('open', () => {
    ws.send(JSON.stringify({
      type: 'create_room',
      playerName
    }));
  });
}

async function joinMultiplayerRoom() {
  isMultiplayer = true;
  playerName = await askQuestion(chalk.cyan('Enter your name: '));
  roomCode = await askQuestion(chalk.cyan('Enter room code: '));
  
  ws = new WebSocket('ws://localhost:8080');
  setupWebSocketHandlers();
  
  ws.on('open', () => {
    ws.send(JSON.stringify({
      type: 'join_room',
      roomCode,
      playerName
    }));
  });
}

// NEW: Function to join random match
async function joinRandomMatch() {
  isMultiplayer = true;
  playerName = await askQuestion(chalk.cyan('Enter your name: '));

  ws = new WebSocket('ws://localhost:8080');
  setupWebSocketHandlers();

  ws.on('open', () => {
    ws.send(JSON.stringify({
      type: 'join_random',
      playerName
    }));
  });
}

function setupWebSocketHandlers() {
  ws.on('message', (data) => {
    const message = JSON.parse(data);
    
    switch (message.type) {
      case 'room_created':
        roomCode = message.roomCode;
        playerId = message.playerId;
        isCreator = message.isCreator;
        console.log(chalk.green(`Room created! Room code: ${roomCode}`));
        displayRoomScreen();
        break;
        
      case 'room_joined':
        roomCode = message.roomCode;
        playerId = message.playerId;
        allPlayers = message.players || [];
        isCreator = allPlayers.find(p => p.id === playerId)?.isCreator || false;
        displayRoomScreen();
        break;
        
      // NEW: Handle random match response
      case 'random_matched':
        roomCode = message.roomCode;
        playerId = message.playerId;
        allPlayers = message.players || [];
        isCreator = false;
        roomStatus = 'waiting';
        displayRoomScreen();
        break;
        
      case 'player_joined':
        console.log(chalk.green(`Player ${message.playerName} joined the room`));
        allPlayers = message.players || [];
        isCreator = allPlayers.find(p => p.id === playerId)?.isCreator || false;
        displayRoomScreen();
        break;
        
      case 'player_left':
        allPlayers = message.players || [];
        isCreator = allPlayers.find(p => p.id === playerId)?.isCreator || false;
        console.log(chalk.yellow('A player left the room'));
        displayRoomScreen();
        break;
        
      case 'game_start':
        roomStatus = 'playing';
        allPlayers = message.players || [];
        startMultiplayerGame();
        break;
        
      case 'player_update':
        if (message.playerId !== playerId) {
          // Update opponent state if needed
        }
        allPlayers = message.players || [];
        displayGame();
        break;
        
      case 'player_game_over':
        allPlayers = message.players || [];
        if (message.playerId === playerId) {
          // Our game is over
          gameOverState = {
            isGameOver: true,
            winner: message.winner,
            players: message.players
          };
        } else {
          // Opponent's game is over
          if (message.allGameOver) {
            gameOverState = {
              isGameOver: true,
              winner: message.winner,
              players: message.players
            };
            roomStatus = 'finished';
          }
        }
        displayGame();
        break;
        
      case 'error':
        console.log(chalk.red(`Error: ${message.message}`));
        if (message.message.includes('Room not found') || message.message.includes('Room is full')) {
          console.log(chalk.cyan('Press any key to return to menu...'));
          process.stdin.once('keypress', () => {
            displayMenu();
          });
        }
        break;
    }
  });
  
  ws.on('close', () => {
    console.log(chalk.red('Disconnected from server'));
    process.exit(0);
  });
}

function startMultiplayerGame() {
  game = new TetrisGame(true, (state) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'game_update',
        state: {
          score: state.score,
          lines: state.lines,
          level: state.level,
          grid: state.grid
        }
      }));
    }
    // Update our own player data
    const playerIndex = allPlayers.findIndex(p => p.id === playerId);
    if (playerIndex !== -1) {
      allPlayers[playerIndex].score = state.score;
      allPlayers[playerIndex].lines = state.lines;
      allPlayers[playerIndex].level = state.level;
    }
    displayGame();
  }, (score, lines, level) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'game_over',
        score,
        lines,
        level
      }));
    }
  });
  
  displayGame();
  game.start();
}

// Main menu
async function main() {
  displayMenu();
  setupGameControls();
  
  process.stdin.on('keypress', (ch, key) => {
    if (key && key.name === 'c' && key.ctrl) {
      process.exit();
    }
  });
  
  rl.on('line', (input) => {
    if (game && !game.gameOver && !gameOverState.isGameOver && roomStatus !== 'waiting') return;
    
    switch (input.trim()) {
      case '1':
        startSoloGame();
        break;
      case '2':
        createMultiplayerRoom();
        break;
      case '3':
        joinMultiplayerRoom();
        break;
      case '4': // NEW: Handle random match option
        joinRandomMatch();
        break;
      case '5':
        process.exit(0);
        break;
      default:
        console.log(chalk.red('Invalid option'));
        displayMenu();
        break;
    }
  });
}

main();