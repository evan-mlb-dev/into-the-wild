import Phaser from 'phaser';
import {
  encounterFor,
  FLOORS,
  rewardEncounter,
  speciesOf,
  trustLabel,
  type Choice,
  type Encounter,
  type RunNode,
  type RunState,
} from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { TrustMeter } from '../ui/TrustMeter';
import { fitCameraToWindow, GAME_HEIGHT, GAME_WIDTH } from './camera';
import { getRun, newRun, setRun } from './runStore';

/** What the choice screen shows: a map node's encounter, a battle reward, or the end of the run. */
export type ChoiceSetup =
  | { readonly mode: 'node'; readonly node: RunNode }
  | { readonly mode: 'reward'; readonly node: RunNode; readonly money: number; readonly offers: readonly string[] }
  | { readonly mode: 'end' };

const PANEL = { w: 380, x: (GAME_WIDTH - 380) / 2, y: 40 };

/** Event, Poké Mart, Pokémon Center, rewards and run end: a title, a text and choices. */
export class ChoiceScene extends Phaser.Scene {
  private setup!: ChoiceSetup;
  private layer!: Phaser.GameObjects.Container;

  constructor() {
    super('choice');
  }

  create(setup: ChoiceSetup): void {
    this.setup = setup;
    fitCameraToWindow(this);
    this.layer = this.add.container();
    this.render();
  }

  private run(): RunState {
    const run = getRun(this);
    if (!run) throw new Error('No run in progress');
    return run;
  }

  private encounter(run: RunState): Encounter {
    const s = this.setup;
    if (s.mode === 'reward') return rewardEncounter(s.money, s.offers.filter((o) => !run.pc.some((p) => p.species === o)), s.node);
    if (s.mode === 'node') return encounterFor(run, s.node) ?? { title: '...', text: '', choices: [] };
    const won = run.status === 'won';
    return {
      title: won ? 'Champion of the region!' : 'The route ends here',
      text: won
        ? 'The legendary Pokémon has been calmed and the villages are safe. Your team will be remembered.'
        : run.trust <= 0
          ? `The villagers lost faith in you. ${trustLabel(run.region)} fell to 0.`
          : 'Your team was defeated. Rest, regroup, and try a new route.',
      choices: [
        {
          id: 'new',
          label: 'Start a new run',
          enabled: true,
          apply: (r) => ({ run: r, message: '' }),
        },
      ],
    };
  }

  private render(message = ''): void {
    this.layer.removeAll(true);
    const run = this.run();
    const enc = this.encounter(run);

    // Run status strip.
    const strip = this.add.graphics();
    drawPanel(strip, 8, 8, GAME_WIDTH - 16, 22);
    const here = this.setup.mode === 'end' ? null : this.setup.node;
    this.layer.add([
      strip,
      this.add.text(16, 19, `₽ ${run.money}`, textStyle(10, '#ffd25a', { fontStyle: 'bold' })).setOrigin(0, 0.5),
      new TrustMeter(this, 90, 10, run.trust, run.maxTrust, 150, trustLabel(run.region)),
      this.add
        .text(GAME_WIDTH - 16, 19, here ? `Floor ${here.floor + 1} / ${FLOORS}` : '', textStyle(8, '#8a95a8'))
        .setOrigin(1, 0.5),
    ]);

    // Encounter panel.
    const g = this.add.graphics();
    this.layer.add(g);
    let y = PANEL.y + 10;
    const title = this.add.text(PANEL.x + 12, y, enc.title, textStyle(14, '#e6ebf2', { fontStyle: 'bold' }));
    y += title.height + 4;
    const art = enc.species ? this.add.image(PANEL.x + PANEL.w - 54, PANEL.y + 10, portraitKey(enc.species)).setOrigin(0).setDisplaySize(42, 42) : null;
    const text = this.add.text(PANEL.x + 12, y, enc.text, textStyle(8, '#c8cdd8', { wordWrap: { width: PANEL.w - (art ? 80 : 24) } }));
    y = Math.max(y + text.height, art ? PANEL.y + 56 : 0) + 10;
    this.layer.add([title, text, ...(art ? [art] : [])]);

    if (message) {
      const m = this.add.text(PANEL.x + 12, y, message, textStyle(8, '#ffe066', { fontStyle: 'bold', wordWrap: { width: PANEL.w - 24 } }));
      this.layer.add(m);
      y += m.height + 8;
    }

    for (const choice of enc.choices) {
      this.choiceButton(choice, PANEL.x + 12, y, PANEL.w - 24);
      y += 32;
    }
    drawPanel(g, PANEL.x, PANEL.y, PANEL.w, y - PANEL.y + 4);
  }

  private choiceButton(choice: Choice, x: number, y: number, w: number): void {
    const g = this.add.graphics();
    const h = 28;
    const draw = (hover: boolean) => {
      g.clear();
      drawPanel(g, x, y, w, h, hover && choice.enabled ? 0xdfe4ea : choice.enabled ? 0x6c7890 : 0x2a3242, hover && choice.enabled ? 0x1d2536 : 0x10141c);
    };
    draw(false);
    const alpha = choice.enabled ? 1 : 0.4;
    let tx = x + 8;
    const objects: Phaser.GameObjects.GameObject[] = [g];
    if (choice.species) {
      objects.push(this.add.image(x + 4, y + 2, portraitKey(choice.species)).setOrigin(0).setDisplaySize(24, 24).setAlpha(alpha));
      tx = x + 34;
    }
    objects.push(
      this.add.text(tx, y + 4, choice.label, textStyle(9, '#e6ebf2', { fontStyle: 'bold' })).setAlpha(alpha),
      this.add.text(tx, y + 16, choice.detail ?? (choice.species ? speciesOf(choice.species).name : ''), textStyle(7, '#8a95a8')).setAlpha(alpha),
    );
    if (choice.cost) {
      objects.push(this.add.text(x + w - 8, y + h / 2, `₽ ${choice.cost}`, textStyle(10, '#ffd25a', { fontStyle: 'bold' })).setOrigin(1, 0.5).setAlpha(alpha));
    }
    const zone = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: choice.enabled });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => draw(true));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => draw(false));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => choice.enabled && this.pick(choice));
    this.layer.add([...objects, zone]);
  }

  private pick(choice: Choice): void {
    if (this.setup.mode === 'end') {
      newRun(this);
      this.scene.start('map');
      return;
    }
    const result = choice.apply(this.run());
    setRun(this, result.run);
    if (result.again) {
      this.render(result.message);
      return;
    }
    if (!result.message) {
      this.scene.start('map');
      return;
    }
    // Show the outcome, then a single Continue.
    this.render(result.message);
    const y = GAME_HEIGHT - 40;
    const cont: Choice = { id: 'continue', label: 'Continue', enabled: true, apply: (r) => ({ run: r, message: '' }) };
    this.layer.each((o: Phaser.GameObjects.GameObject) => {
      if (o instanceof Phaser.GameObjects.Zone) o.disableInteractive();
    });
    this.choiceButton(cont, PANEL.x + 12, y, PANEL.w - 24);
  }
}
