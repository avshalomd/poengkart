import { bucketColor, chanceMode, renderPointsField } from "./chance";
import { BIN_EDGES, BINS, capFirst, cssVar, esc, fmtAvg, HELD_OUT, levelScope, MISSING_COUNTIES, shownCounties, shownPrograms, shownSchools, staleCounties } from "./helpers";
import { CATS, schoolYear, t } from "./i18n";
import { renderControls } from "./intro";
import { layControls } from "./layout";
import { listed } from "./listview";
import { placeToast } from "./locate";
import { anyClusters, foldPanel, laterPublished, renderPanelSum, setLevels, visiblePrivate, visibleSchools } from "./map";
import { S } from './state';
import { bindTitleTips, say } from "./tips";

/* ================= static chrome rendering ================= */
export function renderPanel() {
  renderControls();
  document.getElementById('cat-label')!.textContent = t('catLabel');
  document.getElementById('view-map')!.textContent = t('viewMap');
  document.getElementById('view-list')!.textContent = t('viewList');
  document.getElementById('view-adv')!.textContent = t('viewAdv');
  const over = document.querySelectorAll('#view-toggle .over span');
  over[0].textContent = t('viewMap'); over[1].textContent = t('viewList'); over[2].textContent = t('viewAdv');
  document.getElementById('view-toggle')!.setAttribute('aria-label', t('viewLabel'));
  const co = document.getElementById('calc-open');
  co!.title = t('calcOpen');
  co!.setAttribute('aria-label', t('calcOpen'));
  const counties = shownCounties().filter(c => c.schools);
  const ff = document.getElementById('fylke-field');
  ff!.hidden = counties.length < 2;               // pointless with a single county
  document.getElementById('fylke-label')!.textContent = t('fylkeLabel');
  const fsel: any = document.getElementById('map-fylke');
  fsel.innerHTML = `<option value="all">${t('allFylker')}</option>` +
    counties.map(c => {
      const n = shownSchools().filter(s => s.fylke === c.fylke && s.lat).length;
      return `<option value="${esc(c.fylke)}">${esc(c.fylke)} (${n})</option>`;
    }).join('');
  // the counties without figures are listed, greyed and unselectable, so a
  // parent in Østfold learns the map did not forget their school
  fsel.innerHTML += `<optgroup label="${esc(t('fylkeNoData'))}">` +
    MISSING_COUNTIES.map(f => `<option disabled>${esc(f)}</option>`).join('') + '</optgroup>';
  // and the counties that stopped publishing, while the setting hides them,
  // so a parent in Agder learns where their county went
  const gone = S.showStale ? [] : staleCounties();
  if (gone.length) fsel.innerHTML += `<optgroup label="${esc(t('fylkeNoRecent'))}">` +
    gone.map(f => `<option disabled>${esc(f)}</option>`).join('') + '</optgroup>';
  fsel.value = S.mapFylke;
  const present = new Set();
  shownSchools().filter(s => S.mapFylke === 'all' || s.fylke === S.mapFylke)
    .forEach(s => levelScope(s.programs).forEach(p => present.add(p.category)));
  const sel: any = document.getElementById('map-cat');
  sel.innerHTML = `<option value="all">${t('allCats')}</option>` +
    Object.keys(CATS).filter(c => present.has(c))
      .map(c => `<option value="${c}">${CATS[c][S.lang]}</option>`).join('');
  sel.value = S.mapCat;
  renderPointsField();
  renderPanelSum();
}
export function renderCatNote() {
  const el = document.getElementById('cat-note');
  el!.textContent = S.mapCat === 'all' ? '' :
    t('catNote', shownSchools().filter(s =>
      (S.mapFylke === 'all' || s.fylke === S.mapFylke)
      && shownPrograms(s).some(p => p.category === S.mapCat)).length);
}
export function liftMapControls() {
  layControls();
  placeToast();   // the legend it steers around may have moved or grown
}
// with points entered the legend shows a green/amber/red ramp, but at the
// national zoom every marker is a blue cluster: say why until a dot appears
export function legendZoomHint() {
  const el = document.getElementById('legend-zoom');
  if (!el) return;
  const clustered = anyClusters();
  el.textContent = t('legendZoomHint');
  const was = el.hidden;
  el.hidden = !(chanceMode() && clustered);
  // the line changes the legend's height, which the panel's cap is measured from
  if (el.hidden !== was) liftMapControls();
}
// The school year the forecasts are for, from model.json: one intake for
// every county since 28 Sept 2026 (tools/forecast_year.py), so this is one
// year; «a eller b» only while a model built before that is still served.
export function forecastYears(schools) {
  const ys = [...new Set(schools.map(s => S.MODEL?.schools?.[`${s.fylke}|${s.name}`]?.year).filter(Boolean))].sort();
  return t('yearsOr', ys.map(schoolYear));
}
// the dots are Vg1 unless the reader asked for the later years and the
// counties on screen publish any: the legend says which. Where they do, the
// chip is the switch itself (the settings hold the same one), since readers
// looked for Vg2 where the page says Vg1; where only Vg1 is published it stays
// a label, with nothing to switch to
const SWAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h15l-4-4M20 15H5l4 4"/></svg>';
export function levelChip() {
  if (!laterPublished()) return ` <span class="round lv" title="${esc(t('levelsChipOnlyTitle'))}">Vg1</span>`;
  const on = S.allLevels, lab = on ? t('levelsChipAll') : 'Vg1', tip = t(on ? 'levelsChipAllTitle' : 'levelsChipTitle');
  return ` <button type="button" class="round lv" title="${esc(tip)}" aria-label="${esc(`${lab}. ${tip}`)}">${esc(lab)}${SWAP}</button>`;
}
/** The chip pressed: `at` is where its successor stands once the page is drawn again. */
export function switchLevels(at: string) {
  setLevels(!S.allLevels);
  document.querySelector<HTMLElement>(at)?.focus({ preventScroll: true });
  say(t(S.allLevels ? 'levelsSaidAll' : 'levelsSaidVg1'));
}
export function renderLegend() {
  const rounds = [...new Set(visibleSchools().map(s => s.round).filter(Boolean))];
  const anyUnknown = visibleSchools().some(s => !s.round);
  document.getElementById('legend')!.classList.toggle('by-chance', chanceMode());
  document.getElementById('legend-title')!.innerHTML =
    // the title is short; what the colour stands for in full is its tip
    `<span class="tipped" title="${esc(t(chanceMode() ? 'legendChanceTip' : 'legendAllTip'))}">` +
    esc(chanceMode() ? t('legendChance', fmtAvg(S.myPoints), forecastYears(visibleSchools()))
      : S.mapCat === 'all' ? t('legendAll') : t('legendCat', S.mapCat)) + `</span>` +
    // the chips on a line of their own: run on after the title, «… · beste
    // programområde inntak ikke oppgitt» read as one phrase nobody could parse
    `<span class="lg-chips">` +
    (rounds.length === 1 && !anyUnknown
      ? ` <span class="round" title="${esc(t('roundTitle'))}">${t('roundChip', rounds[0])}</span>`
      : !rounds.length && anyUnknown
      ? ` <span class="round unknown" title="${esc(t('roundUnknownTitle'))}">${capFirst(t('roundUnknown'))}</span>`
      : rounds.length ? ` <span class="round mixed" title="${esc(t('mixedRounds'))}">${t('roundsMixed')}</span>` : '') +
    levelChip() + `</span>`;
  const mix = document.getElementById('legend-mixed');
  mix!.hidden = !(rounds.length > 1 || (rounds.length && anyUnknown));   // said among the keys, one press away
  legendZoomHint();
  mix!.textContent = t('mixedRounds');
  document.getElementById('legend-more-t')!.textContent = t('moreLabel');
  document.getElementById('legend-less-t')!.textContent = t('lessLabel');
  if (chanceMode()) {
    document.getElementById('legend-bins')!.innerHTML = ['likely', 'possible', 'unlikely'].map(b =>
      `<div class="bin"><span class="sw" style="background:${bucketColor(b)}"></span><span class="bl">${t('bandLabel', b)}</span></div>`).join('');
    document.getElementById('legend-size')!.textContent = t('legendChanceSize');
    document.getElementById('legend-none')!.textContent = t('legendNoForecast');
  } else {
    document.getElementById('legend-bins')!.innerHTML = BINS.map((b, i) =>
      `<div class="bin"><span class="sw" style="background:${cssVar(b.css)}"></span><span class="bl">${esc(BIN_EDGES[i])}</span></div>`).join('');
    document.getElementById('legend-size')!.textContent = t('legendSize');
    document.getElementById('legend-none')!.textContent = t('legendNone');
  }
  // "no waitlist" and "filled without points" are not dot states once the
  // dots show chances
  document.getElementById('legend-open')!.parentElement!.hidden = chanceMode();
  document.getElementById('legend-open')!.textContent = t('legendOpen');
  // ...and neither is "how much filled up" a state a held-out county reports:
  // its dots are dashed, and the line names the county on screen
  const held = [...new Set(visibleSchools().filter(s => HELD_OUT.has(s.fylke)).map(s => s.fylke))];
  const heldEl = document.getElementById('legend-held')!;
  heldEl.parentElement!.hidden = chanceMode() || !held.length;
  heldEl.textContent = held.length ? t('legendHeldOut', listed(held), held.length) : '';
  document.getElementById('legend-zero')!.parentElement!.hidden = chanceMode();
  document.getElementById('legend-zero')!.textContent = t('noPoints');
  const privEl = document.getElementById('legend-priv')!;
  privEl.parentElement!.hidden = !visiblePrivate().length;
  privEl.innerHTML = `<span class="tipped" title="${esc(t('legendPrivTip'))}">${esc(t('legendPriv'))}</span>`;
  // the intake-round chip in the title advertises an explanation with a dotted
  // underline and `cursor: help`, and every other surface that does so is bound
  // for touch; the legend was the one that never was, so on a phone the single
  // most load-bearing caveat in the dataset had no way to open
  bindTitleTips(document.getElementById('legend'));
  liftMapControls();
}

export function initChrome() {
  // delegated: the title is written anew on every filter change, this one too,
  // so the new button gets the focus the pressed one had
  document.getElementById('legend-title')!.addEventListener('click', ev => {
    if ((ev.target as Element).closest('button.lv')) switchLevels('#legend-title button.lv');
  });
  // the legend's height feeds the panel's reserve and the control lift, so an
  // unfolded legend has to be measured again. On a phone the two do not both
  // fit unfolded: the control card gives way, as it does to a touch on the map
  // and comes back when the legend closes.
  let gave = false;
  const more = document.getElementById('legend-more') as HTMLDetailsElement;
  const fit = () => {
    const open = more.open, folded = () => document.body.classList.contains('panel-folded');
    if (open && !folded()) { foldPanel(true); gave = folded(); }
    else if (!open && gave) { foldPanel(false); gave = false; }
    liftMapControls();
  };
  more.addEventListener('toggle', fit);
  // «toggle» comes after the first picture: for one frame the map's buttons stood
  // where the open legend had pushed them
  more.querySelector('summary')!.addEventListener('click', ev => { ev.preventDefault(); more.open = !more.open; fit(); });
}
