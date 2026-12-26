// The dial lamp and the clock. The HiFi theme draws the lamp; a theme can't read the time, so this marks the page while it is day.
const DAY_FROM = 7, DAY_TO = 19, HERE = 'hifi-companion', CLOCK = 'hifi-clock', DAY = 'hifi-day', WANTED = 'hf-lit-clock';
export const isDay = (d: Date): boolean => d.getHours() >= DAY_FROM && d.getHours() < DAY_TO;

export class Lamp {
  // the main window's page, where the theme and Style Settings keep their settings, whichever window is in front
  private body = window.document.body;
  private was = this.wanted;
  private seen: MutationObserver;

  /** `picked` runs when the theme's Dial lamp is set to follow the clock while that is still off here. */
  constructor(private follow: () => boolean, picked: () => void) {
    this.set();
    this.seen = new MutationObserver(() => {
      const now = this.wanted, fresh = now && !this.was;
      this.was = now;
      if (fresh && !this.follow()) picked();
    });
    this.seen.observe(this.body, { attributes: true, attributeFilter: ['class'] });
  }
  /** The theme's own setting asks for the clock. */
  get wanted(): boolean { return this.body.hasClass(WANTED); }
  set(): void {
    const on = this.follow();
    for (const [c, v] of [[HERE, true], [CLOCK, on], [DAY, on && isDay(new Date())]] as const) if (this.body.hasClass(c) !== v) this.body.toggleClass(c, v);
  }
  stop(): void { this.seen.disconnect(); this.body.removeClasses([HERE, CLOCK, DAY]); }
}
