// Degen Detox built-in categories.
// Shared by background.js (importScripts), the popup/options page, and the block page.
// Domains also cover every subdomain. Keywords are matched only inside the site's host name
// (never the path), and are chosen to avoid obvious false positives: no "bet" or "sex" on their
// own, because those appear inside ordinary names like "alphabet" or "essex".

// Storage key for "first-run setup finished", shared by background.js, welcome.js, and popup.js.
const DD_ONBOARDING_KEY = "onboardingComplete";

const DD_CATEGORY_ORDER = ["gambling", "adult", "social"];

const DD_DEFAULT_CUSTOM_KEYWORDS = { gambling: [], adult: [], social: [] };

// Well-known legitimate hosts used to screen keywords for false positives.
// A built-in or suggested keyword must not appear inside any of these names.
const DD_KEYWORD_SAFE_HOSTS = [
  "google.com", "www.google.com", "googleapis.com", "gmail.com", "youtube.com", "youtu.be",
  "bing.com", "microsoft.com", "office.com", "live.com", "microsoftonline.com", "github.com", "gitlab.com",
  "wikipedia.org", "en.wikipedia.org", "wikimedia.org", "mediawiki.org",
  "amazon.com", "amazon.co.uk", "aws.amazon.com", "apple.com", "icloud.com",
  "essex.ac.uk", "essex.com", "essex.gov.uk", "essexlive.com", "essexlive.news",
  "middlesex.edu", "middlesex.ac.uk", "middlesex.gov.uk",
  "sussex.ac.uk", "sussex.com", "sussex.gov.uk", "wessex.ac.uk",
  "alphabet.com", "abc.xyz", "betterhelp.com", "betterment.com", "bethel.edu",
  "scunthorpe.gov.uk", "scunthorpe.com",
  "massachusetts.edu", "massachusetts.gov", "classic.com",
  "milford.com", "milford.edu",
  "safebooru.org", "dfs.com", "javascript.com",
  "patreon.com", "discord.com", "twitch.tv", "netflix.com", "spotify.com", "zoom.us",
  "nytimes.com", "bbc.co.uk", "bbc.com", "cnn.com", "washingtonpost.com", "theguardian.com",
  "paypal.com", "venmo.com", "chase.com", "bankofamerica.com", "wellsfargo.com",
  "irs.gov", "usa.gov", "nhs.uk", "gov.uk", "whitehouse.gov",
  "stackoverflow.com", "stackexchange.com", "mozilla.org",
  "harvard.edu", "mit.edu", "stanford.edu", "ox.ac.uk", "cam.ac.uk",
  "weather.com", "walmart.com", "target.com", "etsy.com", "ebay.com",
  "linkedin.com", "slack.com", "craigslist.org", "flickr.com",
  "dropbox.com", "adobe.com", "canva.com", "npmjs.com", "pypi.org", "python.org", "nodejs.org",
  "cloudflare.com", "duckduckgo.com", "yahoo.com",
  "imdb.com", "espn.com", "nfl.com", "nba.com",
  "cdc.gov", "nih.gov", "who.int",
  "booking.com", "airbnb.com", "expedia.com",
  "coursera.org", "khanacademy.org",
  "tesla.com", "ford.com", "gm.com",
  "facebook.com", "instagram.com", "reddit.com", "twitter.com",
  "analytics.google.com", "analysis.gov", "classiccars.com",
  "assessment.gov", "password.com", "passwords.com"
];

const DD_CATEGORIES = {
  gambling: {
    name: "Gambling",
    blurb: "Sportsbooks, casinos, poker, DFS, prediction markets",
    domains: [
      "draftkings.com", "fanduel.com", "betmgm.com", "sportsbook.caesars.com", "casino.caesars.com",
      "caesarssportsbook.com", "bet365.com", "espnbet.com", "betrivers.com", "hardrock.bet",
      "hardrockbet.com", "sportsbook.fanatics.com", "betparx.com", "ballybet.com", "pointsbet.com",
      "betway.com", "williamhill.com", "unibet.com", "betfair.com", "paddypower.com",
      "888casino.com", "888poker.com", "888sport.com", "borgataonline.com", "goldennuggetcasino.com",
      "bovada.lv", "bodog.eu", "betonline.ag", "mybookie.ag", "sportsbetting.ag", "bookmaker.eu",
      "pokerstars.com", "pokerstars.net", "ggpoker.com", "wsop.com", "partypoker.com",
      "prizepicks.com", "underdogfantasy.com",
      "chumbacasino.com", "luckylandslots.com", "pulsz.com", "wowvegas.com", "stake.com",
      "stake.us", "roobet.com", "rollbit.com", "bc.game", "duelbits.com", "shuffle.com",
      "gamdom.com", "fliff.com", "mcluck.com", "hellomillions.com", "high5casino.com",
      "sportzino.com", "chanced.com", "yaycasino.com", "fortunecoins.com", "realprize.com",
      "rolldeluxe.com",
      "1xbet.com", "pinnacle.com", "thunderpick.com", "ignition.casino", "cloudbet.com",
      "neds.com.au", "sportsbet.com.au", "ladbrokes.com", "skybet.com", "coral.co.uk",
      "tab.com.au", "superbook.com", "rainbet.com",
      // Prediction markets
      "kalshi.com", "polymarket.com", "predictit.org", "novig.com", "sporttrade.com",
      "smarkets.com", "manifold.markets"
    ],
    keywords: [
      "casino", "sportsbook", "sportsbet", "betting", "gambl", "poker", "roulette", "blackjack",
      "slots", "bingo", "sweepstake", "wager", "lotto", "lottery", "bookie", "parlay"
    ]
  },
  adult: {
    name: "Adult",
    blurb: "Porn, cams, creator sites, NSFW AI chat",
    domains: [
      // Tube / video
      "pornhub.com", "pornhub.org", "pornhub.net", "pornhubpremium.com",
      "xvideos.com", "xvideos.es", "xnxx.com", "xnxx.es", "xnxx.tv",
      "xhamster.com", "xhamster.desi", "xhamsterlive.com",
      "redtube.com", "youporn.com", "tube8.com", "spankbang.com",
      "eporner.com", "youjizz.com", "motherless.com", "beeg.com",
      "tnaflix.com", "txxx.com", "erome.com", "gotporn.com", "porngo.com",
      "hqporner.com", "sxyprn.com", "porntrex.com", "pornhat.com",
      "porntube.com", "porn.com", "sex.com", "4tube.com", "pornhd.com",
      "thisvid.com", "xfreehd.com", "fapello.com",
      "missav.com", "jable.tv", "javlibrary.com", "javdb.com",
      "modelhub.com", "pornpics.com", "imagefap.com",
      "bellesa.co", "literotica.com",
      // Studios / networks
      "brazzers.com", "realitykings.com", "bangbros.com", "naughtyamerica.com",
      "digitalplayground.com", "adulttime.com", "vixen.com", "blacked.com",
      "tushy.com", "bang.com",
      // Creators / fans
      "onlyfans.com", "fansly.com", "manyvids.com", "loyalfans.com",
      "justfor.fans", "fancentro.com", "fanvue.com", "alua.com",
      "clips4sale.com", "iwantclips.com", "admireme.vip",
      // Cams
      "chaturbate.com", "stripchat.com", "bongacams.com", "livejasmin.com", "jasmin.com",
      "cam4.com", "camsoda.com", "myfreecams.com", "streamate.com",
      "imlive.com", "flirt4free.com", "xcams.com", "camwhores.tv", "camwhores.video",
      "adultwork.com", "dirtyroulette.com",
      // Hentai / image boards
      "e-hentai.org", "exhentai.org", "nhentai.net", "f95zone.to",
      "hanime.tv", "hentaihaven.xxx", "hentaifox.com", "hentai2read.com",
      "9hentai.to", "tsumino.com", "hitomi.la", "fakku.net",
      "rule34.xxx", "rule34video.com", "rule34.paheal.net", "paheal.net",
      "gelbooru.com", "danbooru.donmai.us", "xbooru.com", "realbooru.com",
      "e621.net", "sankakucomplex.com", "hentai-foundry.com", "imhentai.xxx",
      // NSFW AI chat / generators
      "candy.ai", "crushon.ai", "spicychat.ai", "janitorai.com", "ourdream.ai",
      "dreamgf.ai", "promptchan.ai", "muah.ai", "kupid.ai", "soulgen.net",
      "pornpen.ai", "chub.ai", "pornjoy.ai"
    ],
    keywords: [
      "porn", "porno", "xxx", "nsfw", "hentai", "camgirl", "nudes", "nude",
      "xnxx", "xvideo", "xhamster", "onlyfans", "fansly", "manyvids",
      "camsex", "sexcam", "adultcam", "xxxcam", "porncam", "nudecam",
      "erotic", "fetish", "escort",
      "pornhub", "redtube", "youporn", "chaturbate", "stripchat", "bongacams",
      "rule34", "nhentai", "exhentai", "hanime", "hentaihaven",
      "camwhores", "literotica", "fapello",
      "aiporn", "pornai", "nsfwai",
      "porntube", "xxxtube", "xxxvideo", "adulttube",
      "lewd", "thothub"
    ]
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
  self.DD_DEFAULT_CUSTOM_KEYWORDS = DD_DEFAULT_CUSTOM_KEYWORDS;
  self.DD_KEYWORD_SAFE_HOSTS = DD_KEYWORD_SAFE_HOSTS;
}
