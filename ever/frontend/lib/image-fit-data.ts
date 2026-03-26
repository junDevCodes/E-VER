/** 노트북(image_fit_api_server.ipynb) 기반 카테고리/닉네임/속성/사이즈 데이터. */

export const FASHIONPEDIA_CATEGORIES: Record<number, string> = {
  0: "shirt, blouse", 1: "top, t-shirt, sweatshirt", 2: "sweater",
  3: "cardigan", 4: "jacket", 5: "vest",
  6: "pants", 7: "shorts", 8: "skirt",
  9: "coat", 10: "dress", 11: "jumpsuit", 12: "cape",
};

export const UPPERBODY_IDS = new Set([0, 1, 2, 3, 4, 5]);
export const LOWERBODY_IDS = new Set([6, 7, 8]);
export const WHOLEBODY_IDS = new Set([9, 10, 11, 12]);

export function catToDbCategory(catId: number): string {
  if (UPPERBODY_IDS.has(catId)) return "top";
  if (LOWERBODY_IDS.has(catId)) return "bottom";
  if (catId === 10 || catId === 11) return "dress";
  if (catId === 9 || catId === 12) return "outer";
  return "top";
}

export const NICKNAMES_BY_CATEGORY: Record<number, string[]> = {
  0: ["classic shirt", "blouse", "polo shirt", "henley shirt", "rugby shirt", "sailor shirt"],
  1: ["classic t-shirt", "crop top", "halter top", "camisole", "tank top",
      "peasant top", "tube top", "tunic top", "smock top", "hoodie", "undershirt"],
  2: ["sweater", "turtleneck sweater", "cable knit sweater"],
  3: ["cardigan", "long cardigan", "cropped cardigan"],
  4: ["blazer", "puffer jacket", "biker jacket", "trucker jacket", "bomber jacket",
      "anorak", "safari jacket", "windbreaker", "track jacket", "varsity jacket",
      "crop jacket", "tuxedo jacket", "bolero"],
  5: ["vest", "knit vest", "puffer vest", "suit vest"],
  6: ["jeans", "sweatpants", "leggings", "cargo pants", "culottes",
      "capri pants", "harem pants", "track pants", "crop pants"],
  7: ["short shorts", "bermuda shorts", "cargo shorts", "boardshorts",
      "skort", "culotte shorts", "lounge shorts"],
  8: ["tutu skirt", "kilt", "wrap skirt", "skater skirt", "cargo skirt",
      "sheath skirt", "accordion skirt", "tulip skirt", "godet skirt", "prairie skirt"],
  9: ["trench coat", "pea coat", "puffer coat", "duffle coat", "parka",
      "duster coat", "raincoat", "kimono", "robe", "military coat", "swing coat"],
  10: ["wrap dress", "slip dress", "shift dress", "shirt dress", "sundress",
       "bodycon dress", "sweater dress", "skater dress", "kaftan", "gown"],
  11: ["jumpsuit", "romper", "overalls"],
  12: ["cape", "poncho", "cloak"],
};

export const ATTRIBUTE_OPTIONS: Record<string, string[]> = {
  neckline: ["crew neck", "v-neck", "round neck", "turtleneck", "mock neck",
             "scoop neck", "boat neck", "square neck", "cowl neck", "hood",
             "collared", "mandarin collar", "peter pan collar", "shawl collar",
             "sweetheart", "off-shoulder", "one-shoulder", "halter", "strapless"],
  opening_type: ["pullover", "button-up", "zip-up", "wrap", "snap", "hook-and-eye", "open front", "toggle"],
  textile_pattern: ["plain", "stripe", "plaid", "check", "polka dot", "floral",
                    "paisley", "geometric", "abstract", "animal print", "camo",
                    "tie-dye", "color block", "houndstooth", "herringbone", "argyle"],
  silhouette: ["fitted", "slim", "regular", "relaxed", "loose", "oversized",
               "A-line", "straight", "flared", "tapered", "wide-leg", "bootcut", "skinny"],
  primary_color: ["white", "black", "gray", "navy", "blue", "red", "green",
                  "yellow", "pink", "purple", "orange", "brown", "beige", "cream",
                  "olive", "burgundy", "teal", "coral", "denim blue", "khaki"],
};

type SizeChart = Record<string, Record<string, number>>;
type GenderCharts = Record<string, SizeChart>;

export const MOCK_SIZE_CHART: Record<string, GenderCharts> = {
  men: {
    shirts:  { XS:{shoulder:42,chest:92,sleeve:60,length:65}, S:{shoulder:44,chest:98,sleeve:62,length:67}, M:{shoulder:46,chest:104,sleeve:64,length:69}, L:{shoulder:48,chest:110,sleeve:66,length:71}, XL:{shoulder:50,chest:118,sleeve:67,length:73}, "2XL":{shoulder:52,chest:126,sleeve:68,length:75} },
    tshirt:  { XS:{shoulder:42,chest:92,sleeve:19,length:65}, S:{shoulder:44,chest:98,sleeve:20,length:67}, M:{shoulder:46,chest:104,sleeve:21,length:69}, L:{shoulder:48,chest:110,sleeve:22,length:71}, XL:{shoulder:50,chest:118,sleeve:23,length:73}, "2XL":{shoulder:52,chest:126,sleeve:24,length:75} },
    jacket:  { XS:{shoulder:42,chest:98,sleeve:61,length:64}, S:{shoulder:44,chest:104,sleeve:63,length:66}, M:{shoulder:46,chest:110,sleeve:65,length:68}, L:{shoulder:48,chest:118,sleeve:67,length:70}, XL:{shoulder:50,chest:126,sleeve:68,length:72}, "2XL":{shoulder:52,chest:134,sleeve:69,length:74} },
    coat:    { XS:{shoulder:44,chest:104,sleeve:62,length:82}, S:{shoulder:46,chest:110,sleeve:64,length:85}, M:{shoulder:48,chest:116,sleeve:66,length:88}, L:{shoulder:50,chest:124,sleeve:68,length:91}, XL:{shoulder:52,chest:132,sleeve:69,length:94}, "2XL":{shoulder:54,chest:140,sleeve:70,length:97} },
    vest:    { XS:{shoulder:42,chest:94,length:60}, S:{shoulder:44,chest:100,length:62}, M:{shoulder:46,chest:106,length:64}, L:{shoulder:48,chest:112,length:66}, XL:{shoulder:50,chest:120,length:68}, "2XL":{shoulder:52,chest:128,length:70} },
    pants:   { XS:{waist:72,hip:90,thigh:52,rise:25,outseam:100,hem:34}, S:{waist:76,hip:94,thigh:54,rise:26,outseam:102,hem:36}, M:{waist:80,hip:98,thigh:56,rise:27,outseam:104,hem:38}, L:{waist:86,hip:104,thigh:60,rise:28,outseam:106,hem:40}, XL:{waist:92,hip:110,thigh:64,rise:29,outseam:108,hem:42}, "2XL":{waist:100,hip:118,thigh:68,rise:30,outseam:110,hem:44} },
    shorts:  { XS:{waist:72,hip:90,thigh:54,rise:25,outseam:46,hem:42}, S:{waist:76,hip:94,thigh:56,rise:26,outseam:48,hem:44}, M:{waist:80,hip:98,thigh:58,rise:27,outseam:50,hem:46}, L:{waist:86,hip:104,thigh:62,rise:28,outseam:52,hem:48}, XL:{waist:92,hip:110,thigh:66,rise:29,outseam:54,hem:50}, "2XL":{waist:100,hip:118,thigh:70,rise:30,outseam:56,hem:52} },
  },
  women: {
    shirts:  { XS:{shoulder:36,chest:90,sleeve:54,length:56}, S:{shoulder:38,chest:96,sleeve:56,length:58}, M:{shoulder:40,chest:102,sleeve:58,length:60}, L:{shoulder:42,chest:108,sleeve:59,length:62}, XL:{shoulder:44,chest:116,sleeve:60,length:64}, "2XL":{shoulder:46,chest:124,sleeve:61,length:66} },
    tshirt:  { XS:{shoulder:36,chest:90,sleeve:16,length:56}, S:{shoulder:38,chest:96,sleeve:17,length:58}, M:{shoulder:40,chest:102,sleeve:18,length:60}, L:{shoulder:42,chest:108,sleeve:19,length:62}, XL:{shoulder:44,chest:116,sleeve:20,length:64}, "2XL":{shoulder:46,chest:124,sleeve:21,length:66} },
    jacket:  { XS:{shoulder:36,chest:86,sleeve:55,length:56}, S:{shoulder:38,chest:92,sleeve:57,length:58}, M:{shoulder:40,chest:98,sleeve:59,length:60}, L:{shoulder:42,chest:106,sleeve:60,length:62}, XL:{shoulder:44,chest:114,sleeve:61,length:64}, "2XL":{shoulder:46,chest:122,sleeve:62,length:66} },
    coat:    { XS:{shoulder:38,chest:92,sleeve:55,length:87}, S:{shoulder:40,chest:98,sleeve:57,length:90}, M:{shoulder:42,chest:104,sleeve:59,length:93}, L:{shoulder:44,chest:112,sleeve:60,length:96}, XL:{shoulder:46,chest:120,sleeve:61,length:99}, "2XL":{shoulder:48,chest:128,sleeve:62,length:102} },
    vest:    { XS:{shoulder:36,chest:90,length:52}, S:{shoulder:38,chest:96,length:54}, M:{shoulder:40,chest:102,length:56}, L:{shoulder:42,chest:108,length:58}, XL:{shoulder:44,chest:116,length:60}, "2XL":{shoulder:46,chest:124,length:62} },
    pants:   { XS:{waist:62,hip:86,thigh:50,rise:24,outseam:96,hem:30}, S:{waist:66,hip:90,thigh:52,rise:25,outseam:98,hem:32}, M:{waist:70,hip:94,thigh:54,rise:26,outseam:100,hem:34}, L:{waist:76,hip:100,thigh:58,rise:27,outseam:102,hem:36}, XL:{waist:82,hip:108,thigh:62,rise:28,outseam:104,hem:38}, "2XL":{waist:90,hip:116,thigh:66,rise:29,outseam:106,hem:40} },
    shorts:  { XS:{waist:62,hip:86,thigh:52,rise:24,outseam:40,hem:38}, S:{waist:66,hip:90,thigh:54,rise:25,outseam:42,hem:40}, M:{waist:70,hip:94,thigh:56,rise:26,outseam:44,hem:42}, L:{waist:76,hip:100,thigh:60,rise:27,outseam:46,hem:44}, XL:{waist:82,hip:108,thigh:64,rise:28,outseam:48,hem:46}, "2XL":{waist:90,hip:116,thigh:68,rise:29,outseam:50,hem:48} },
    skirt:   { XS:{waist:62,hip:86,outseam:56}, S:{waist:66,hip:90,outseam:58}, M:{waist:70,hip:94,outseam:60}, L:{waist:76,hip:100,outseam:62}, XL:{waist:82,hip:108,outseam:64}, "2XL":{waist:90,hip:116,outseam:66} },
    dress:   { XS:{shoulder:36,chest:88,waist:72,sleeve:54,length:87}, S:{shoulder:38,chest:94,waist:76,sleeve:56,length:90}, M:{shoulder:40,chest:100,waist:80,sleeve:58,length:93}, L:{shoulder:42,chest:106,waist:86,sleeve:59,length:96}, XL:{shoulder:44,chest:114,waist:92,sleeve:60,length:99}, "2XL":{shoulder:46,chest:122,waist:100,sleeve:61,length:102} },
  },
};

/** 카테고리 ID → 사이즈 차트 키 매핑 */
export function getChartKey(catId: number): string {
  switch (catId) {
    case 0: return "shirts";
    case 1: return "tshirt";
    case 2: case 3: return "shirts"; // sweater/cardigan → shirts 기준
    case 4: return "jacket";
    case 5: return "vest";
    case 6: return "pants";
    case 7: return "shorts";
    case 8: return "skirt";
    case 9: return "coat";
    case 10: return "dress";
    case 11: return "dress"; // jumpsuit → dress 기준
    case 12: return "coat";  // cape → coat 기준
    default: return "tshirt";
  }
}

/** 사이즈 차트의 키를 DB garment_sizes 필드명으로 변환 */
export function chartToDbFields(dims: Record<string, number>): Record<string, number> {
  const map: Record<string, string> = {
    shoulder: "shoulder_width_cm", chest: "chest_cm", length: "total_length_cm",
    waist: "waist_cm", hip: "hip_cm", sleeve: "sleeve_length_cm",
    outseam: "total_length_cm", rise: "rise_cm", thigh: "thigh_cm", hem: "hem_cm",
  };
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(dims)) {
    const dbKey = map[k];
    if (dbKey) result[dbKey] = v;
  }
  return result;
}

const _PX = "https://images.pexels.com/photos";
const _PQ = "auto=compress&cs=tinysrgb&w=400";

export const SEED_GARMENTS = [
  { name: "화이트 티셔츠 (남)", catId: 1, nickname: "classic t-shirt", neckline: "crew neck", pattern: "plain", color: "white", gender: "men", chartKey: "tshirt", thumbnail: `${_PX}/11671964/pexels-photo-11671964.jpeg?${_PQ}` },
  { name: "블랙 티셔츠 (남)", catId: 1, nickname: "classic t-shirt", neckline: "crew neck", pattern: "plain", color: "black", gender: "men", chartKey: "tshirt", thumbnail: `${_PX}/8532616/pexels-photo-8532616.jpeg?${_PQ}` },
  { name: "스트라이프 스웨터 (남)", catId: 2, nickname: "sweater", neckline: "crew neck", pattern: "stripe", color: "navy", gender: "men", chartKey: "shirts", thumbnail: `${_PX}/45982/pexels-photo-45982.jpeg?${_PQ}` },
  { name: "패딩 점퍼 (남)", catId: 9, nickname: "puffer coat", pattern: "plain", color: "black", gender: "men", chartKey: "coat", thumbnail: `${_PX}/6045049/pexels-photo-6045049.jpeg?${_PQ}` },
  { name: "청바지 (남)", catId: 6, nickname: "jeans", silhouette: "straight", pattern: "plain", color: "denim blue", gender: "men", chartKey: "pants", thumbnail: undefined },
  { name: "화이트 티셔츠 (여)", catId: 1, nickname: "classic t-shirt", neckline: "crew neck", pattern: "plain", color: "white", gender: "women", chartKey: "tshirt", thumbnail: `${_PX}/12039633/pexels-photo-12039633.jpeg?${_PQ}` },
  { name: "원피스 (여)", catId: 10, nickname: "shift dress", neckline: "round neck", pattern: "plain", color: "black", gender: "women", chartKey: "dress", thumbnail: undefined },
  { name: "슬랙스 (여)", catId: 6, nickname: "jeans", silhouette: "straight", pattern: "plain", color: "black", gender: "women", chartKey: "pants", thumbnail: undefined },
];
