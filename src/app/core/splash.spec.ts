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

  it('holds it for 6 seconds after someone lands, even if everything is ready sooner', () => {
    expect(SPLASH_MIN_MS).toBe(6000);
    hideSplash(doc, 300);
    jasmine.clock().tick(5600);
    expect(splash()?.classList).not.toContain('splash-done');
    jasmine.clock().tick(200);
    expect(splash()?.classList).toContain('splash-done');
  });

  it('fades out straight away if loading took longer than that', () => {
    hideSplash(doc, 9000);
    jasmine.clock().tick(1);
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
