/**
 * SpriteThumbnail Web Component
 * Renders a thumbnail of a single sprite frame that auto-sizes to fit its container
 */

import { createFrameCanvas } from "/src/frameCanvas.js";

import type { Sprite, SpriteFrame } from "/src/spriteTypes.js";

type ThumbnailData = Pick<Sprite, "width" | "height" | "palette"> &
  Pick<SpriteFrame, "pixels">;

class SpriteThumbnail extends HTMLElement {
  #spriteData: ThumbnailData | null = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this.render();
  }

  set spriteData(data: ThumbnailData | null) {
    this.#spriteData = data;
    this.render();
  }

  get spriteData() {
    return this.#spriteData;
  }

  render() {
    if (!this.#spriteData) {
      this.shadowRoot!.innerHTML = `
        <style>
          :host {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 100%;
            height: 100%;
            min-width: 0;
            min-height: 0;
          }
          .empty {
            aspect-ratio: 1;
            max-width: 100%;
            max-height: 100%;
            background: transparent;
          }
        </style>
        <div class="empty"></div>
      `;
      return;
    }

    const { width, height, pixels } = this.#spriteData;

    this.shadowRoot!.innerHTML = `
      <style>
        :host {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          min-width: 0;
          min-height: 0;
        }
        .container {
          flex: 1;
          position: relative;
          aspect-ratio: ${width} / ${height};
          max-width: 100%;
          max-height: 100%;
          background: transparent;
          overflow: hidden;
        }
        canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          image-rendering: pixelated;
        }
      </style>
      <div class="container"></div>
    `;
    this.shadowRoot!.querySelector(".container")!.appendChild(
      createFrameCanvas(this.#spriteData, pixels),
    );
  }
}

customElements.define("sprite-thumbnail", SpriteThumbnail);

declare global {
  interface HTMLElementTagNameMap {
    "sprite-thumbnail": SpriteThumbnail;
  }
}

export default SpriteThumbnail;
