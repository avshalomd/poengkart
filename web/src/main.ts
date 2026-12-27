// The stylesheets are in the page itself (layouts/Base.astro), and the map
// engine is asked for once the first frame stands (map.ts loadEngine).
import { initI18n } from './i18n'; import { initHelpers } from './helpers'; import { initChance } from './chance';
import { initMap } from './map'; import { initChrome } from './chrome'; import { initSidebar } from './sidebar';
import { initChart } from './chart'; import { initPrograms } from './programs'; import { initFeedback } from './feedback';
import { initTips } from './tips'; import { initIntro } from './intro'; import { initPrefs } from './prefs';
import { initSearch } from './search'; import { initSearchov } from './searchov'; import { initLocate } from './locate';
import { initListview } from './listview'; import { initPlaces } from './places'; import { initCalc } from './calc'; import { initLang } from './lang';
import { initBoot, boot } from './boot';
import { initRadgiver } from './radgiver';
import { exposeGlobals } from './globals';

// the former top-level statements, in the order the one-file app ran them
for (const init of [initI18n, initHelpers, initChance, initMap, initChrome, initSidebar, initChart, initPrograms,
  initFeedback, initTips, initIntro, initPrefs, initSearch, initSearchov, initLocate, initListview, initPlaces, initCalc, initLang, initBoot, initRadgiver]) init();
exposeGlobals();
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
