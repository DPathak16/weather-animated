import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';

import { SITE, absoluteUrl, cityDescription, cityTitle, homeTitle } from './seo';
import type { Suggestion } from './weather.models';

/**
 * Keeps the page's search-engine tags (description, canonical address, link previews) in step with
 * what's on screen. The page title is the app's to set, since it also shows the temperature.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private doc = inject(DOCUMENT);
  private meta = inject(Meta);

  home(): void {
    this.apply(homeTitle(), SITE.homeDescription, '/');
  }

  /** A place's page. Without a page address (your location) it describes the home page. */
  place(place: Suggestion, path: string | null): void {
    if (!path) return this.home();
    this.apply(cityTitle(place.name), cityDescription(place), path);
  }

  /** An address that isn't a place: keep it out of search results. */
  missing(): void {
    this.apply(homeTitle(), SITE.homeDescription, null);
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
  }

  private apply(title: string, description: string, path: string | null): void {
    this.meta.removeTag("name='robots'");
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!path) {
      link?.remove();
      this.meta.removeTag("property='og:url'");
      return;
    }
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = absoluteUrl(path);
    this.meta.updateTag({ property: 'og:url', content: absoluteUrl(path) });
  }
}
