import * as consumedInput from './consumedInput';
import * as inputMapping from './inputMapping';
import type { InputAxisData } from './axis';
import type { ConsumedInput } from './consumedInput';
import type { InputControllerConfig } from './inputMapping';

/** Maps per-frame input onto axes. Layers override `readInput`. */
export class InputController {
  config: InputControllerConfig;
  /** Whether input deltas are applied to the configured axes. */
  enabled = true;
  /** This frame's input. */
  readonly input: ConsumedInput = consumedInput.create();
  private readonly held: InputAxisData[] = [];

  constructor(config: InputControllerConfig) {
    this.config = config;
  }

  /** Feeds every configured source's shaped delta and hold state into its axes. */
  update = (): void => {
    inputMapping.feedAxes(this.held, this.config, this.readInput(), this.enabled);
  };

  /** Lets go of the axes it holds, for a controller that stops updating. */
  release = (): void => {
    inputMapping.release(this.held);
  };

  /** This frame's input, read from wherever the layer gets it. */
  protected readInput(): ConsumedInput {
    return this.input;
  }
}
