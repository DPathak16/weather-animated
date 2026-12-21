import { SPLASH_MIN_MS, hideSplash } from './splash';

describe('hideSplash', () => {
  let doc: Document;

  beforeEach(() => {
    jasmine.clock().install();
    doc = document.implementation.createHTMLDocument('test');
    doc.body.innerHTML = '<div id="splash"></div><app-root></app-root>';
  });

  afterEach(() => jasmine.clock().uninstall());

  const splash = () => doc.getElementById('splash');

  it('fades the loading screen out, then removes it', () => {
    hideSplash(doc, SPLASH_MIN_MS + 1000);
    jasmine.clock().tick(1);
    expect(splash()?.classList).toContain('splash-done');
    jasmine.clock().tick(1000);
    expect(splash()).toBeNull();
    expect(doc.querySelector('app-root')).not.toBeNull();
  });

  it('keeps it up for a moment if everything loads at once, so it never just flickers', () => {
    hideSplash(doc, 100);
    jasmine.clock().tick(SPLASH_MIN_MS - 150);
    expect(splash()?.classList).not.toContain('splash-done');
    jasmine.clock().tick(100);
    expect(splash()?.classList).toContain('splash-done');
  });

  it('is safe to call again, or when there is no loading screen', () => {
    hideSplash(doc, SPLASH_MIN_MS);
    hideSplash(doc, SPLASH_MIN_MS);
    jasmine.clock().tick(2000);
    expect(splash()).toBeNull();
    expect(() => hideSplash(doc, SPLASH_MIN_MS)).not.toThrow();
  });
});
