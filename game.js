const chalk = require('chalk');
const windowSize = require('window-size');

class TetrisGame {
  constructor(isMultiplayer = false, onUpdate = null, onGameOver = null) {
    this.width = 10;
    this.height = 20;
    this.grid = this.createEmptyGrid();
    this.currentPiece = this.randomPiece();
    this.nextPiece = this.randomPiece();
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.gameOver = false;
    this.isMultiplayer = isMultiplayer;
    this.onUpdate = onUpdate;
    this.onGameOver = onGameOver;
    this.fallInterval = null;
    this.fallSpeed = 1000 - (this.level - 1) * 100;
    this.colors = {
      I: chalk.cyan,
      J: chalk.blue,
      L: chalk.rgb(255, 165, 0), // orange
      O: chalk.yellow,
      S: chalk.green,
      T: chalk.magenta,
      Z: chalk.red,
      grid: chalk.gray,
      border: chalk.white,
      text: chalk.white,
      highlight: chalk.yellowBright,
      background: chalk.bgBlack
    };
  }

  createEmptyGrid() {
    return Array.from({ length: this.height }, () => 
      Array.from({ length: this.width }, () => 0)
    );
  }

  getPieceShape(type) {
    const shapes = {
      I: [[1, 1, 1, 1]],
      J: [[1, 0, 0], [1, 1, 1]],
      L: [[0, 0, 1], [1, 1, 1]],
      O: [[1, 1], [1, 1]],
      S: [[0, 1, 1], [1, 1, 0]],
      T: [[0, 1, 0], [1, 1, 1]],
      Z: [[1, 1, 0], [0, 1, 1]]
    };
    return shapes[type] || shapes.I;
  }

  randomPiece() {
    const pieces = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
    const type = pieces[Math.floor(Math.random() * pieces.length)];
    return {
      type,
      shape: this.getPieceShape(type),
      x: Math.floor(this.width / 2) - 1,
      y: 0,
      rotation: 0
    };
  }

  rotatePiece() {
    const oldShape = this.currentPiece.shape;
    const rows = oldShape.length;
    const cols = oldShape[0].length;
    
    const newShape = Array.from({ length: cols }, (_, i) =>
      Array.from({ length: rows }, (_, j) => oldShape[rows - 1 - j][i])
    );
    
    const oldShapeBackup = this.currentPiece.shape;
    this.currentPiece.shape = newShape;
    
    if (this.collision()) {
      this.currentPiece.shape = oldShapeBackup;
      return false;
    }
    
    return true;
  }

  collision() {
    const { shape, x, y } = this.currentPiece;
    
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (shape[row][col] !== 0) {
          const newX = x + col;
          const newY = y + row;
          
          if (
            newX < 0 || 
            newX >= this.width || 
            newY >= this.height || 
            (newY >= 0 && this.grid[newY][newX] !== 0)
          ) {
            return true;
          }
        }
      }
    }
    
    return false;
  }

  mergePiece() {
    const { shape, x, y } = this.currentPiece;
    
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (shape[row][col] !== 0) {
          const gridY = y + row;
          const gridX = x + col;
          
          if (gridY >= 0) {
            this.grid[gridY][gridX] = this.currentPiece.type;
          }
        }
      }
    }
  }

  clearLines() {
    let linesCleared = 0;
    
    for (let row = this.height - 1; row >= 0; row--) {
      if (this.grid[row].every(cell => cell !== 0)) {
        this.grid.splice(row, 1);
        this.grid.unshift(Array.from({ length: this.width }, () => 0));
        linesCleared++;
        row++;
      }
    }
    
    if (linesCleared > 0) {
      const points = [0, 100, 300, 500, 800];
      this.score += points[linesCleared] * this.level;
      this.lines += linesCleared;
      
      this.level = Math.floor(this.lines / 10) + 1;
      this.fallSpeed = Math.max(100, 1000 - (this.level - 1) * 100);
      
      if (this.fallInterval) {
        clearInterval(this.fallInterval);
        this.fallInterval = setInterval(() => this.moveDown(), this.fallSpeed);
      }
    }
    
    return linesCleared;
  }

  moveLeft() {
    this.currentPiece.x--;
    if (this.collision()) {
      this.currentPiece.x++;
      return false;
    }
    return true;
  }

  moveRight() {
    this.currentPiece.x++;
    if (this.collision()) {
      this.currentPiece.x--;
      return false;
    }
    return true;
  }

  moveDown() {
    this.currentPiece.y++;
    if (this.collision()) {
      this.currentPiece.y--;
      this.mergePiece();
      this.clearLines();
      
      if (this.currentPiece.y <= 0) {
        this.gameOver = true;
        if (this.fallInterval) {
          clearInterval(this.fallInterval);
        }
        if (this.onGameOver) {
          this.onGameOver(this.score, this.lines, this.level);
        }
        return false;
      }
      
      this.currentPiece = this.nextPiece;
      this.nextPiece = this.randomPiece();
    }
    
    if (this.onUpdate) {
      this.onUpdate({
        score: this.score,
        lines: this.lines,
        level: this.level,
        grid: this.grid,
        currentPiece: this.currentPiece,
        nextPiece: this.nextPiece
      });
    }
    
    return true;
  }

  drop() {
    while (this.moveDown()) {
      // Continue moving down until collision
    }
  }

  start() {
    if (this.fallInterval) {
      clearInterval(this.fallInterval);
    }
    this.fallInterval = setInterval(() => this.moveDown(), this.fallSpeed);
  }

  pause() {
    if (this.fallInterval) {
      clearInterval(this.fallInterval);
      this.fallInterval = null;
    }
  }

  resume() {
    if (!this.fallInterval && !this.gameOver) {
      this.fallInterval = setInterval(() => this.moveDown(), this.fallSpeed);
    }
  }

  getState() {
    return {
      score: this.score,
      lines: this.lines,
      level: this.level,
      grid: this.grid,
      currentPiece: this.currentPiece,
      nextPiece: this.nextPiece
    };
  }

  // Render functions for terminal display
  renderGrid() {
    const displayGrid = this.grid.map(row => [...row]);
    const { shape, x, y, type } = this.currentPiece;
    
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (shape[row][col] !== 0) {
          const gridY = y + row;
          const gridX = x + col;
          if (gridY >= 0 && gridY < this.grid.length && gridX >= 0 && gridX < this.grid[0].length) {
            displayGrid[gridY][gridX] = type;
          }
        }
      }
    }
    
    return displayGrid;
  }

  renderNextPiece() {
    const { shape, type } = this.nextPiece;
    const grid = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => 0));
    
    const offsetX = Math.floor((4 - shape[0].length) / 2);
    const offsetY = Math.floor((4 - shape.length) / 2);
    
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (shape[row][col] !== 0) {
          grid[offsetY + row][offsetX + col] = type;
        }
      }
    }
    
    return grid;
  }

  getColor(type) {
    return this.colors[type] || this.colors.text;
  }
}

module.exports = TetrisGame;