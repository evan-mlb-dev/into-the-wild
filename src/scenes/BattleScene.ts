import Phaser from 'phaser';
import {
  canMoveTo,
  createDemoState,
  moveUnit,
  reachableTiles,
  unitAt,
  type GameState,
  type Position,
  type Terrain,
} from '../engine';

export const TILE = 64;

const TERRAIN_COLORS: Record<Terrain, number> = {
  plain: 0x8fbf6a,
  grass: 0x4f8f3a,
  water: 0x3f7fbf,
  rock: 0x6b6460,
  building: 0xb08a5a,
};

/** Placeholder rendering of the battle grid. Reads engine state, never mutates it. */
export class BattleScene extends Phaser.Scene {
  private state!: GameState;
  private selectedId: string | null = null;
  private board!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private unitLayer!: Phaser.GameObjects.Container;

  constructor() {
    super('battle');
  }

  create(): void {
    this.state = createDemoState();
    this.board = this.add.graphics();
    this.overlay = this.add.graphics();
    this.unitLayer = this.add.container();

    this.drawBoard();
    this.drawUnits();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.onTileClicked({ x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) });
    });
  }

  private onTileClicked(pos: Position): void {
    const clicked = unitAt(this.state, pos);
    if (clicked?.side === 'player') {
      this.selectedId = clicked.id === this.selectedId ? null : clicked.id;
    } else if (this.selectedId && canMoveTo(this.state, this.selectedId, pos)) {
      this.state = moveUnit(this.state, this.selectedId, pos);
      this.selectedId = null;
      this.drawUnits();
    } else {
      this.selectedId = null;
    }
    this.drawOverlay();
  }

  private drawBoard(): void {
    const g = this.board;
    g.clear();
    for (let y = 0; y < this.state.height; y++) {
      for (let x = 0; x < this.state.width; x++) {
        const tile = this.state.tiles[y * this.state.width + x];
        if (!tile) continue;
        g.fillStyle(TERRAIN_COLORS[tile.terrain]);
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
        g.lineStyle(1, 0x000000, 0.25);
        g.strokeRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    if (!this.selectedId) return;
    g.fillStyle(0xffffff, 0.3);
    for (const p of reachableTiles(this.state, this.selectedId)) {
      g.fillRect(p.x * TILE + 4, p.y * TILE + 4, TILE - 8, TILE - 8);
    }
    const sel = this.state.units.find((u) => u.id === this.selectedId);
    if (sel) {
      g.lineStyle(3, 0xffe066);
      g.strokeRect(sel.pos.x * TILE + 2, sel.pos.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }

  private drawUnits(): void {
    this.unitLayer.removeAll(true);
    for (const u of this.state.units) {
      if (u.hp <= 0) continue;
      const cx = u.pos.x * TILE + TILE / 2;
      const cy = u.pos.y * TILE + TILE / 2;
      const color = u.side === 'player' ? 0x3a7bd5 : 0xd5463a;
      const body = this.add.circle(cx, cy, TILE * 0.32, color).setStrokeStyle(2, 0xffffff);
      const label = this.add
        .text(cx, cy, u.species.slice(0, 3).toUpperCase(), { fontFamily: 'monospace', fontSize: '14px', color: '#fff' })
        .setOrigin(0.5);
      const hp = this.add
        .text(cx, cy + TILE * 0.38, `${u.hp}/${u.maxHp}`, { fontFamily: 'monospace', fontSize: '11px', color: '#fff' })
        .setOrigin(0.5);
      this.unitLayer.add([body, label, hp]);
    }
  }
}
