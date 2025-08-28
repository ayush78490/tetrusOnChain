const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: 8080 });

const rooms = new Map();
const randomMatchmakingQueue = [];
let randomRoomCounter = 0;

const generateRoomCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();
const generateRandomRoomCode = () => `RANDOM_${++randomRoomCounter}`;

class GameRoom {
  constructor(roomCode, creatorId, isRandomRoom = false, maxPlayers = 2) {
    this.roomCode = roomCode;
    this.creatorId = creatorId;
    this.isRandomRoom = isRandomRoom;
    this.maxPlayers = maxPlayers;
    this.players = new Map();
    this.matchmakingTimer = null;
    this.gameState = {
      status: 'waiting', // waiting, playing, finished
      players: {},
      gameOver: false,
      winner: null
    };
    
    // Start matchmaking timer for random rooms
    if (isRandomRoom) {
      this.startMatchmakingTimer();
    }
  }

  startMatchmakingTimer() {
    this.matchmakingTimer = setTimeout(() => {
      console.log(`Starting game for random room ${this.roomCode} after 30 seconds`);
      this.startGame();
    }, 30000); // 30 seconds
  }

  clearMatchmakingTimer() {
    if (this.matchmakingTimer) {
      clearTimeout(this.matchmakingTimer);
      this.matchmakingTimer = null;
    }
  }

  addPlayer(ws, playerName, playerId = null) {
    const id = playerId || Math.random().toString(36).substring(2, 9);
    this.players.set(id, { 
      ws, 
      playerName, 
      score: 0, 
      lines: 0, 
      level: 1,
      grid: this.createEmptyGrid(),
      gameOver: false
    });
    
    // Check if we should start the game immediately (4 players in random room)
    if (this.isRandomRoom && this.players.size >= 4) {
      this.clearMatchmakingTimer();
      console.log(`Starting game for random room ${this.roomCode} - 4 players joined`);
      setTimeout(() => {
        this.startGame();
      }, 1000); // Small delay to let UI update
    }
    
    this.broadcast({
      type: 'player_joined',
      playerId: id,
      playerName,
      players: this.getPlayersData(),
      isCreator: id === this.creatorId
    });

    return id;
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    
    // If creator leaves in non-random room, assign new creator
    if (playerId === this.creatorId && this.players.size > 0 && !this.isRandomRoom) {
      const newCreatorId = Array.from(this.players.keys())[0];
      this.creatorId = newCreatorId;
    }
    
    this.broadcast({
      type: 'player_left',
      playerId,
      players: this.getPlayersData(),
      creatorId: this.creatorId
    });

    if (this.players.size === 0) {
      this.clearMatchmakingTimer();
      rooms.delete(this.roomCode);
    }
  }

  getPlayersData() {
    return Array.from(this.players.entries()).map(([id, data]) => ({
      id, 
      name: data.playerName, 
      score: data.score, 
      lines: data.lines,
      level: data.level,
      gameOver: data.gameOver,
      isCreator: id === this.creatorId && !this.isRandomRoom
    }));
  }

  createEmptyGrid() {
    return Array.from({ length: 20 }, () => Array.from({ length: 10 }, () => 0));
  }

  startGame() {
    if (this.gameState.status !== 'waiting') return false;
    
    this.clearMatchmakingTimer();
    this.gameState.status = 'playing';
    this.gameState.gameOver = false;
    this.gameState.winner = null;
    
    // Reset all players' game state
    for (const [playerId, player] of this.players.entries()) {
      player.gameOver = false;
      player.score = 0;
      player.lines = 0;
      player.level = 1;
      player.grid = this.createEmptyGrid();
    }
    
    this.broadcast({
      type: 'game_start',
      players: this.getPlayersData()
    });
    
    return true;
  }

  updatePlayerState(playerId, state) {
    const player = this.players.get(playerId);
    if (player) {
      player.score = state.score;
      player.lines = state.lines;
      player.level = state.level;
      player.grid = state.grid;
      
      this.broadcast({
        type: 'player_update',
        playerId,
        score: state.score,
        lines: state.lines,
        level: state.level,
        grid: state.grid,
        players: this.getPlayersData()
      }, playerId);
    }
  }

  playerGameOver(playerId, score, lines, level) {
    const player = this.players.get(playerId);
    if (player) {
      player.gameOver = true;
      player.score = score;
      player.lines = lines;
      player.level = level;
      
      // Check if all players are done
      let allGameOver = true;
      let winner = null;
      let highestScore = -1;
      
      for (const [id, playerData] of this.players.entries()) {
        if (!playerData.gameOver) {
          allGameOver = false;
        }
        
        if (playerData.score > highestScore) {
          highestScore = playerData.score;
          winner = id;
        }
      }
      
      if (allGameOver) {
        this.gameState.status = 'finished';
        this.gameState.gameOver = true;
        this.gameState.winner = winner;
      }
      
      this.broadcast({
        type: 'player_game_over',
        playerId,
        score,
        lines,
        level,
        allGameOver: allGameOver,
        winner: allGameOver ? winner : null,
        players: this.getPlayersData()
      });
    }
  }

  canJoin() {
    return this.gameState.status === 'waiting' && this.players.size < this.maxPlayers;
  }

  broadcast(message, excludePlayerId = null) {
    const data = JSON.stringify(message);
    for (const [playerId, player] of this.players.entries()) {
      if (playerId !== excludePlayerId && player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(data);
      }
    }
  }
}

function findOrCreateRandomRoom() {
  // First, try to find an existing random room that can accept more players
  for (const [roomCode, room] of rooms.entries()) {
    if (room.isRandomRoom && room.canJoin()) {
      return room;
    }
  }
  
  // If no suitable room found, create a new one
  const roomCode = generateRandomRoomCode();
  const room = new GameRoom(roomCode, null, true, 4); // Random rooms can have up to 4 players
  rooms.set(roomCode, room);
  return room;
}

wss.on('connection', (ws) => {
  console.log('New client connected');
  
  let currentRoom = null;
  let currentPlayerId = null;

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      
      switch (message.type) {
        case 'create_room':
          const roomCode = generateRoomCode();
          const playerId = Math.random().toString(36).substring(2, 9);
          const room = new GameRoom(roomCode, playerId, false, 2); // Regular rooms have 2 players max
          rooms.set(roomCode, room);
          currentRoom = room;
          currentPlayerId = room.addPlayer(ws, message.playerName, playerId);
          
          ws.send(JSON.stringify({
            type: 'room_created',
            roomCode,
            playerId: currentPlayerId,
            isCreator: true
          }));
          break;
          
        case 'join_room':
          if (rooms.has(message.roomCode)) {
            const room = rooms.get(message.roomCode);
            
            if (room.canJoin()) {
              currentRoom = room;
              currentPlayerId = room.addPlayer(ws, message.playerName);
              
              ws.send(JSON.stringify({
                type: 'room_joined',
                roomCode: message.roomCode,
                playerId: currentPlayerId,
                players: room.getPlayersData()
              }));
            } else {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Room is full or game has already started'
              }));
            }
          } else {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'Room not found'
            }));
          }
          break;

        case 'join_random':
          const randomRoom = findOrCreateRandomRoom();
          currentRoom = randomRoom;
          currentPlayerId = randomRoom.addPlayer(ws, message.playerName);
          
          ws.send(JSON.stringify({
            type: 'random_matched',
            roomCode: randomRoom.roomCode,
            playerId: currentPlayerId,
            players: randomRoom.getPlayersData()
          }));
          break;
          
        case 'start_game':
          if (currentRoom && currentPlayerId === currentRoom.creatorId && !currentRoom.isRandomRoom) {
            const started = currentRoom.startGame();
            if (!started) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Cannot start game'
              }));
            }
          }
          break;
          
        case 'game_update':
          if (currentRoom) {
            currentRoom.updatePlayerState(currentPlayerId, message.state);
          }
          break;
          
        case 'game_over':
          if (currentRoom) {
            currentRoom.playerGameOver(currentPlayerId, message.score, message.lines, message.level);
          }
          break;
          
        case 'restart_game':
          if (currentRoom && currentPlayerId === currentRoom.creatorId && 
              currentRoom.gameState.status === 'finished' && !currentRoom.isRandomRoom) {
            currentRoom.startGame();
          }
          break;
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
    if (currentRoom && currentPlayerId) {
      currentRoom.removePlayer(currentPlayerId);
    }
  });
});

console.log('WebSocket server running on port 8080');
console.log('Random matchmaking rooms support up to 4 players');
console.log('Games auto-start after 30 seconds or when 4 players join');