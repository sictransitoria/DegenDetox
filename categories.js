// Degen Detox built-in categories.
// Shared by background.js (importScripts), the popup/options page, and the block page.
// Domains also cover every subdomain. Keywords are matched only inside the site's host name
// (never the path), and are chosen to avoid obvious false positives: no "bet" or "sex" on their
// own, because those appear inside ordinary names like "alphabet" or "essex".

// Storage key for "first-run setup finished", shared by background.js, welcome.js, and popup.js.
const DD_ONBOARDING_KEY = "onboardingComplete";

const DD_CATEGORY_ORDER = ["gambling", "adult", "social"];

const DD_CATEGORIES = {
  gambling: {
    name: "Gambling",
    blurb: "Sportsbooks, casinos, poker, DFS, prediction markets",
    domains: [
      "draftkings.com", "fanduel.com", "betmgm.com", "sportsbook.caesars.com", "casino.caesars.com",
      "caesarssportsbook.com", "bet365.com", "espnbet.com", "betrivers.com", "hardrock.bet",
      "sportsbook.fanatics.com", "betparx.com", "ballybet.com", "pointsbet.com", "betway.com",
      "williamhill.com", "unibet.com", "betfair.com", "paddypower.com", "888casino.com",
      "888poker.com", "888sport.com", "borgataonline.com", "goldennuggetcasino.com",
      "bovada.lv", "betonline.ag", "mybookie.ag", "pokerstars.com", "pokerstars.net",
      "ggpoker.com", "wsop.com", "partypoker.com", "prizepicks.com", "underdogfantasy.com",
      "chumbacasino.com", "luckylandslots.com", "pulsz.com", "wowvegas.com", "stake.com",
      "stake.us", "roobet.com", "rollbit.com", "bc.game", "duelbits.com", "shuffle.com",
      "gamdom.com", "fliff.com", "mcluck.com", "hellomillions.com", "high5casino.com",
      // Prediction markets
      "kalshi.com", "polymarket.com", "predictit.org", "novig.com", "sporttrade.com"
    ],
    keywords: ["casino", "sportsbook", "sportsbet", "betting", "gambl", "poker", "roulette", "blackjack"]
  },
  adult: {
    name: "Adult",
    blurb: "Porn, cams, creator sites, NSFW AI chat",
    domains: [
      "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com", "youporn.com",
      "tube8.com", "spankbang.com", "eporner.com", "youjizz.com", "motherless.com", "beeg.com",
      "tnaflix.com", "txxx.com", "erome.com", "brazzers.com", "realitykings.com", "bangbros.com",
      "onlyfans.com", "fansly.com", "manyvids.com", "chaturbate.com", "stripchat.com",
      "bongacams.com", "livejasmin.com", "cam4.com", "camsoda.com", "myfreecams.com",
      "e-hentai.org", "nhentai.net", "f95zone.to",
      "candy.ai", "crushon.ai", "spicychat.ai", "janitorai.com", "ourdream.ai",
      "dreamgf.ai", "promptchan.ai", "muah.ai", "kupid.ai", "soulgen.net"
    ],
    keywords: ["porn", "xxx", "nsfw", "hentai", "camgirl", "nudes"]
  },
  social: {
    name: "Social media",
    blurb: "Feeds and endless scrolling",
    domains: [
      "facebook.com", "fb.com", "instagram.com", "tiktok.com", "x.com", "twitter.com",
      "reddit.com", "redd.it", "snapchat.com", "threads.net", "threads.com", "tumblr.com",
      "pinterest.com"
    ],
    keywords: []
  }
};

if (typeof self !== "undefined") {
  self.DD_CATEGORIES = DD_CATEGORIES;
  self.DD_CATEGORY_ORDER = DD_CATEGORY_ORDER;
  self.DD_ONBOARDING_KEY = DD_ONBOARDING_KEY;
}