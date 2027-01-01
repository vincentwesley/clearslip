// Which ids and class names mean "an ad goes here", and which words are only an ad's label. Pure.

const WORD = "ads?|adslots?|adunit|adbox|adspace|adwrap(?:per)?|adcontainer|adbanner|adholder|adplaceholder|adsense|adsbygoogle|advert\\w*|dfp|gpt|mpu|leaderboard|skyscraper|sponsor(?:ed)?|taboola|outbrain";
const TOKEN = new RegExp(`(?:^|[\\s_-])(?:${WORD})(?=$|[\\s_-]|\\d)`, "i");
/** `adSlot`, `rightAd`, `AdContainer`, but not `loadAdapter` or `readAddress`. */
const CAMEL = /(?:^|[\s_-]|[a-z])Ads?(?=$|[\s_-]|\d|(?:Slot|Unit|Box|Space|Wrap|Container|Banner|Holder|Placeholder|Label|Column|Rail|Block|Area|Zone)s?)|(?:^|[\s_-])ads?(?=(?:Slot|Unit|Box|Space|Wrap|Container|Banner|Holder|Placeholder|Label|Column|Rail|Block|Area|Zone)s?)/;
/** Names that say the opposite, or a page's own feature. */
const NOT = /(?:^|[\s_-])(?:no|non|without|hide|post|classified|my|create|new)-?ads?(?=$|[\s_-])|ad-?free|adless|leaderboard-(?:table|row|list|entry|player)/i;

export const isAdName = (id: string, classes: string): boolean =>
  [id, ...classes.split(/\s+/)].some((n) => n !== "" && n.length < 120 && (TOKEN.test(n) || CAMEL.test(n)) && !NOT.test(n));

const LABEL = /^(?:[^\p{L}\p{N}]|ads?|advert(?:isement|isment|ising|orial)?s?|publicit(?:y|é|à)|publicidad|publicidade|anzeige|werbung|reklame?|iklan|sponsored|sponsor|promoted|by|our|partners?|continue reading below|story continues below|scroll to continue|广告|廣告|広告|광고)+$/iu;
/** Only an ad's label: "Advertisement", "ADS", "Iklan". */
export const isLabel = (text: string): boolean => text.length <= 60 && LABEL.test(text.trim().replace(/\s+/g, " "));
