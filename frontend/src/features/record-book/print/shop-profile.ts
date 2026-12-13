/**
 * What is printed on the shop's own bill page, copied from the sample page the owner sent
 * (13 Dec 2026). Edit here if a phone number or the address changes.
 */
export const SHOP_PROFILE = {
  nameEn: "ITTEHAD",
  nameUrduMain: "اتحاد",
  nameUrduSub: "آئرن اینڈ ہارڈ ویئر سٹور",
  /** As printed on the paper: two lines beside the big name */
  nameUrduSubLines: ["آئرن اینڈ", "ہارڈ ویئر سٹور"],
  phones: [
    { name: "شاہد محمود", number: "0300-2659170" },
    { name: "حافظ عمیر", number: "0304-9527083" },
  ],
  footerLines: [
    "ہمارے ہاں اینگل، پٹی، چادر، CRC، HR دستیاب ہے اور نئے ٹریلر تیار کیے جاتے ہیں",
    "نیز بینڈنگ کٹنگ کا کام تسلی بخش کیا جاتا ہے",
  ],
  address: "ایف ایف سی چوک گوٹھ ماچھی صادق آباد",
} as const;

/**
 * Where things sit on the bill page, in millimetres from the top-left corner.
 *
 * NOT MEASURED YET. These are estimates from a folded, angled photo, on an assumed
 * A5 page (148 × 210 mm). Before printing onto real bill pages, the owner measures a
 * blank page and these numbers are corrected.
 */
export const BILL_PAGE_LAYOUT = {
  measured: false,
  widthMm: 148,
  heightMm: 210,
  headerBottomMm: 44,
  phonesYMm: 48.5,
  dateLineYMm: 56,
  firstRuleYMm: 64,
  ruleGapMm: 6.4,
  ruleCount: 15,
  marginXMm: 10,
  footerTopMm: 163,
  addressBandTopMm: 182,
} as const;
