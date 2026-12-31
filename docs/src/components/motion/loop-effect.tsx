import { LitElement, customElement, property } from "@yukino.js/lit-jsx";
import { animate } from "motion";
import type { DOMKeyframesDefinition } from "motion";

import { reducedMotion } from "@/lib/motion";

declare global {
  interface HTMLElementTagNameMap {
    "loop-effect": LoopEffectElement;
  }
}

@customElement("loop-effect")
export class LoopEffectElement extends LitElement {
  @property({ attribute: false })
  keyframes: DOMKeyframesDefinition = {};
  private animation?: { stop: () => void };
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.animation?.stop();
  }
  @property({ type: Number }) duration = 4;
  @property() ease: "linear" | "easeInOut" = "easeInOut";

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override firstUpdated(): void {
    if (reducedMotion()) {
      return;
    }
    this.animation = animate(this, this.keyframes, {
      duration: this.duration,
      repeat: Infinity,
      ease: this.ease,
    });
  }
}
