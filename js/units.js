// Volumes are stored in millilitres and shown in the user's chosen system.

import { formatNumber, getLocale } from './i18n.js';

export const ML_PER_FL_OZ = 29.5735;

// Regions that use US customary volumes by default.
const US_CUSTOMARY = new Set(['US', 'LR', 'MM', 'PR', 'GU', 'AS', 'VI', 'MP', 'UM']);

export function defaultUnits(locale = navigator.language) {
  try {
    const region = new Intl.Locale(locale).maximize().region;
    return US_CUSTOMARY.has(region) ? 'us' : 'metric';
  } catch {
    return 'metric';
  }
}

// Named drink sizes, in the system's own unit (ml or US fl oz).
const DRINK_SIZES = {
  metric: [['small', 150], ['cup', 250], ['mug', 350], ['can', 375], ['bottle', 600], ['large', 1000]],
  us: [['small', 4], ['cup', 8], ['mug', 12], ['can', 12], ['bottle', 16.9], ['large', 32]],
};

const VOID_SIZES = {
  metric: [50, 100, 150, 200, 250, 300, 400, 500],
  us: [2, 3, 5, 7, 8, 10, 14, 17],
};

export function toMl(value, units) {
  return units === 'us' ? Math.round(value * ML_PER_FL_OZ) : Math.round(value);
}

export function fromMl(ml, units) {
  return units === 'us' ? Math.round((ml / ML_PER_FL_OZ) * 10) / 10 : ml;
}

export function drinkSizes(units) {
  return DRINK_SIZES[units].map(([key, value]) => ({ key, ml: toMl(value, units) }));
}

export function voidSizes(units) {
  return VOID_SIZES[units].map((value) => toMl(value, units));
}

export function unitLabel(units) {
  return units === 'us' ? 'fluid-ounce' : 'milliliter';
}

export function formatVolume(ml, units) {
  if (ml == null) return '';
  if (units === 'us') {
    const oz = ml / ML_PER_FL_OZ;
    return formatNumber(oz, { style: 'unit', unit: 'fluid-ounce', unitDisplay: 'short', maximumFractionDigits: oz < 10 ? 1 : 0 });
  }
  if (ml >= 1000) {
    return formatNumber(ml / 1000, { style: 'unit', unit: 'liter', unitDisplay: 'short', maximumFractionDigits: 2 });
  }
  return formatNumber(ml, { style: 'unit', unit: 'milliliter', unitDisplay: 'short', maximumFractionDigits: 0 });
}

export function unitSymbol(units) {
  // The bare unit as the locale writes it, for input labels: "ml", "fl oz".
  const parts = new Intl.NumberFormat(getLocale(), { style: 'unit', unit: unitLabel(units), unitDisplay: 'short' }).formatToParts(1);
  return parts.filter((p) => p.type === 'unit').map((p) => p.value).join('').trim();
}
