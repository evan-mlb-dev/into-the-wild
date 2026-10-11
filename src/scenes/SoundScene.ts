import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { fitCameraToWindow, GAME_HEIGHT } from './camera';

/**
 * Sound menu, on top of every screen: a speaker button in the bottom-left corner opens a
 * small panel with music and effects volumes and a mute toggle. F8 mutes/unmutes anywhere.
 */
const STEPS = 10;
const PANEL = { x: 4, y: GAME_HEIGHT - 96, w: 150, h: 76 };

export class SoundScene extends Phaser.Scene {
  private icon!: Phaser.GameObjects.Graphics;
  private panel!: Phaser.GameObjects.Container;

  constructor() {
    super('sound');
  }

  create(): void {
    fitCameraToWindow(this);
    this.icon = this.add.graphics();
    this.drawIcon(false);
    const zone = this.add.zone(4, GAME_HEIGHT - 16, 14, 13).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.drawIcon(true));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.drawIcon(false));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.play('click');
      this.panel.setVisible(!this.panel.visible);
      if (this.panel.visible) this.buildPanel();
    });
    this.panel = this.add.container().setVisible(false);

    const onKey = (e: KeyboardEvent) => {
      // F8, not M: typing the debug word "masterball" must not toggle the sound.
      if (e.key !== 'F8') return;
      e.preventDefault();
      audio.update({ muted: !audio.settings.muted });
      this.drawIcon(false);
      if (this.panel.visible) this.buildPanel();
    };
    window.addEventListener('keydown', onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('keydown', onKey));
  }

  /** Speaker with sound waves, or a red cross when muted. */
  private drawIcon(hover: boolean): void {
    const g = this.icon;
    const x = 4;
    const y = GAME_HEIGHT - 16;
    g.clear();
    drawPanel(g, x, y, 14, 13, hover ? 0xdfe4ea : 0x46546e);
    g.fillStyle(0xe6ebf2).fillRect(x + 3, y + 5, 2, 3).fillTriangle(x + 5, y + 6.5, x + 8, y + 3, x + 8, y + 10);
    if (audio.settings.muted) {
      g.lineStyle(1.5, 0xff6a5c).lineBetween(x + 9, y + 4, x + 12, y + 9).lineBetween(x + 12, y + 4, x + 9, y + 9);
    } else {
      g.lineStyle(1, 0xe6ebf2).beginPath().arc(x + 8, y + 6.5, 2.5, -0.9, 0.9).strokePath();
      g.lineStyle(1, 0xe6ebf2, 0.7).beginPath().arc(x + 8, y + 6.5, 4.5, -0.9, 0.9).strokePath();
    }
  }

  private buildPanel(): void {
    this.panel.removeAll(true);
    const g = this.add.graphics();
    drawPanel(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    this.panel.add([g, this.add.text(PANEL.x + 6, PANEL.y + 5, 'SOUND', textStyle(8, '#e6ebf2', { fontStyle: 'bold' }))]);
    this.slider('Music', PANEL.y + 20, audio.settings.music, (v) => audio.update({ music: v }));
    this.slider('Effects', PANEL.y + 36, audio.settings.sfx, (v) => {
      audio.update({ sfx: v });
      audio.play('select');
    });
    // Mute toggle.
    const muted = audio.settings.muted;
    const box = this.add.graphics();
    drawPanel(box, PANEL.x + 6, PANEL.y + 55, 10, 10, 0x8a95a8, muted ? 0xff6a5c : 0x141a26);
    const label = this.add.text(PANEL.x + 21, PANEL.y + 60, 'Mute all  (F8)', textStyle(7, '#c8cdd8')).setOrigin(0, 0.5);
    const zone = this.add.zone(PANEL.x + 6, PANEL.y + 53, 90, 14).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.update({ muted: !audio.settings.muted });
      audio.play('click');
      this.drawIcon(false);
      this.buildPanel();
    });
    this.panel.add([box, label, zone]);
  }

  /** Label plus 10 clickable segments. */
  private slider(name: string, y: number, value: number, onChange: (v: number) => void): void {
    this.panel.add(this.add.text(PANEL.x + 6, y + 4, name, textStyle(7, '#c8cdd8')).setOrigin(0, 0.5));
    const filled = Math.round(value * STEPS);
    for (let i = 0; i < STEPS; i++) {
      const x = PANEL.x + 52 + i * 9;
      const seg = this.add.rectangle(x, y, 7, 8, i < filled ? 0x6fb7ff : 0x2a3242).setOrigin(0).setStrokeStyle(1, 0x0b0d12);
      seg.setInteractive({ useHandCursor: true }).on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        // Clicking the first lit segment again turns the volume off.
        onChange(i === 0 && filled === 1 ? 0 : (i + 1) / STEPS);
        this.buildPanel();
      });
      this.panel.add(seg);
    }
  }
}
