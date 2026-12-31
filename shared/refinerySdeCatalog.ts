/* eslint-disable */
/**
 * AUTO-GENERATED FROM OFFICIAL CCP EVE ONLINE SDE (JSONL).
 * DO NOT EDIT BY HAND — run `npm run sync:sde` to update for new EVE patches.
 *
 * Source: https://developers.eveonline.com/static-data/eve-online-static-data-latest-jsonl.zip
 * SDE Build: 3857798
 * Release Date: 2026-12-17T11:18:34Z
 * Included Items: 391 reprocessable Asteroid / Moon / Ice types (raw & compressed)
 * Output Materials: 45 SDE materials
 */

import type { RefineryCatalogItem, RefineryMaterialDef } from './refineryData.ts';

export const REFINERY_SDE_META = {
  "buildNumber": 3857798,
  "releaseDate": "2026-12-17T11:18:34Z",
  "itemCount": 391,
  "materialCount": 45
} as const;

export const REFINERY_SDE_MATERIALS: readonly RefineryMaterialDef[] = [
  {
    "id": "tritanium",
    "name": "Tritanium",
    "typeId": 34,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "pyerite",
    "name": "Pyerite",
    "typeId": 35,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "mexallon",
    "name": "Mexallon",
    "typeId": 36,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "isogen",
    "name": "Isogen",
    "typeId": 37,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "nocxium",
    "name": "Nocxium",
    "typeId": 38,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "zydrine",
    "name": "Zydrine",
    "typeId": 39,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "megacyte",
    "name": "Megacyte",
    "typeId": 40,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "morphite",
    "name": "Morphite",
    "typeId": 11399,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "neo_jadarite",
    "name": "Neo-Jadarite",
    "typeId": 76374,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "eleutrium",
    "name": "Eleutrium",
    "typeId": 88087,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "flawed_crystalline_raspite",
    "name": "Flawed Crystalline Raspite",
    "typeId": 92569,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "flawed_crystalline_polycrase",
    "name": "Flawed Crystalline Polycrase",
    "typeId": 92570,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "flawed_crystalline_moissanite",
    "name": "Flawed Crystalline Moissanite",
    "typeId": 92571,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "flawed_crystalline_kangite",
    "name": "Flawed Crystalline Kangite",
    "typeId": 92572,
    "volume": 0.01,
    "category": "mineral"
  },
  {
    "id": "aberrant_raspite",
    "name": "Aberrant Raspite",
    "typeId": 97512,
    "volume": 0.001,
    "category": "mineral"
  },
  {
    "id": "aberrant_polycrase",
    "name": "Aberrant Polycrase",
    "typeId": 97513,
    "volume": 0.001,
    "category": "mineral"
  },
  {
    "id": "aberrant_moissanite",
    "name": "Aberrant Moissanite",
    "typeId": 97514,
    "volume": 0.001,
    "category": "mineral"
  },
  {
    "id": "aberrant_kangite",
    "name": "Aberrant Kangite",
    "typeId": 97515,
    "volume": 0.001,
    "category": "mineral"
  },
  {
    "id": "heavy_water",
    "name": "Heavy Water",
    "typeId": 16272,
    "volume": 0.4,
    "category": "ice"
  },
  {
    "id": "liquid_ozone",
    "name": "Liquid Ozone",
    "typeId": 16273,
    "volume": 0.4,
    "category": "ice"
  },
  {
    "id": "helium_isotopes",
    "name": "Helium Isotopes",
    "typeId": 16274,
    "volume": 0.03,
    "category": "ice"
  },
  {
    "id": "strontium_clathrates",
    "name": "Strontium Clathrates",
    "typeId": 16275,
    "volume": 3,
    "category": "ice"
  },
  {
    "id": "oxygen_isotopes",
    "name": "Oxygen Isotopes",
    "typeId": 17887,
    "volume": 0.03,
    "category": "ice"
  },
  {
    "id": "nitrogen_isotopes",
    "name": "Nitrogen Isotopes",
    "typeId": 17888,
    "volume": 0.03,
    "category": "ice"
  },
  {
    "id": "hydrogen_isotopes",
    "name": "Hydrogen Isotopes",
    "typeId": 17889,
    "volume": 0.03,
    "category": "ice"
  },
  {
    "id": "hydrocarbons",
    "name": "Hydrocarbons",
    "typeId": 16633,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "atmospheric_gases",
    "name": "Atmospheric Gases",
    "typeId": 16634,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "evaporite_deposits",
    "name": "Evaporite Deposits",
    "typeId": 16635,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "silicates",
    "name": "Silicates",
    "typeId": 16636,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "tungsten",
    "name": "Tungsten",
    "typeId": 16637,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "titanium",
    "name": "Titanium",
    "typeId": 16638,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "scandium",
    "name": "Scandium",
    "typeId": 16639,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "cobalt",
    "name": "Cobalt",
    "typeId": 16640,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "chromium",
    "name": "Chromium",
    "typeId": 16641,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "vanadium",
    "name": "Vanadium",
    "typeId": 16642,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "cadmium",
    "name": "Cadmium",
    "typeId": 16643,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "platinum",
    "name": "Platinum",
    "typeId": 16644,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "mercury",
    "name": "Mercury",
    "typeId": 16646,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "caesium",
    "name": "Caesium",
    "typeId": 16647,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "hafnium",
    "name": "Hafnium",
    "typeId": 16648,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "technetium",
    "name": "Technetium",
    "typeId": 16649,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "dysprosium",
    "name": "Dysprosium",
    "typeId": 16650,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "neodymium",
    "name": "Neodymium",
    "typeId": 16651,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "promethium",
    "name": "Promethium",
    "typeId": 16652,
    "volume": 0.05,
    "category": "moon"
  },
  {
    "id": "thulium",
    "name": "Thulium",
    "typeId": 16653,
    "volume": 0.05,
    "category": "moon"
  }
];

export const REFINERY_COMPRESSED_PAIR_BY_TYPE_ID: Readonly<Record<number, number>> = {
  "18": 62528,
  "19": 62572,
  "20": 62536,
  "21": 62548,
  "22": 62568,
  "1223": 62564,
  "1224": 62524,
  "1225": 62560,
  "1226": 62540,
  "1227": 62532,
  "1228": 62520,
  "1229": 62552,
  "1230": 62516,
  "1231": 62544,
  "1232": 62556,
  "11396": 62586,
  "16262": 28434,
  "16263": 28438,
  "16264": 28433,
  "16265": 28444,
  "16266": 28439,
  "16267": 28435,
  "16268": 28437,
  "16269": 28440,
  "17425": 62569,
  "17426": 62570,
  "17428": 62565,
  "17429": 62566,
  "17432": 62561,
  "17433": 62562,
  "17436": 62557,
  "17437": 62558,
  "17440": 62549,
  "17441": 62550,
  "17444": 62545,
  "17445": 62546,
  "17448": 62541,
  "17449": 62542,
  "17452": 62537,
  "17453": 62538,
  "17455": 62529,
  "17456": 62530,
  "17459": 62525,
  "17460": 62526,
  "17463": 62521,
  "17464": 62522,
  "17466": 62573,
  "17467": 62574,
  "17470": 62517,
  "17471": 62518,
  "17865": 62553,
  "17866": 62554,
  "17867": 62533,
  "17868": 62534,
  "17869": 62587,
  "17870": 62588,
  "17975": 28443,
  "17976": 28441,
  "17977": 28442,
  "17978": 28436,
  "28433": 16264,
  "28434": 16262,
  "28435": 16267,
  "28436": 17978,
  "28437": 16268,
  "28438": 16263,
  "28439": 16266,
  "28440": 16269,
  "28441": 17976,
  "28442": 17977,
  "28443": 17975,
  "28444": 16265,
  "45490": 62463,
  "45491": 62460,
  "45492": 62454,
  "45493": 62457,
  "45494": 62474,
  "45495": 62471,
  "45496": 62477,
  "45497": 62468,
  "45498": 62483,
  "45499": 62486,
  "45500": 62489,
  "45501": 62480,
  "45502": 62492,
  "45503": 62501,
  "45504": 62498,
  "45506": 62495,
  "45510": 62510,
  "45511": 62507,
  "45512": 62504,
  "45513": 62513,
  "46280": 62464,
  "46281": 62467,
  "46282": 62461,
  "46283": 62466,
  "46284": 62455,
  "46285": 62456,
  "46286": 62458,
  "46287": 62459,
  "46288": 62475,
  "46289": 62476,
  "46290": 62472,
  "46291": 62473,
  "46292": 62478,
  "46293": 62479,
  "46294": 62469,
  "46295": 62470,
  "46296": 62484,
  "46297": 62485,
  "46298": 62487,
  "46299": 62488,
  "46300": 62490,
  "46301": 62491,
  "46302": 62481,
  "46303": 62482,
  "46304": 62493,
  "46305": 62494,
  "46306": 62502,
  "46307": 62503,
  "46308": 62499,
  "46309": 62500,
  "46310": 62496,
  "46311": 62497,
  "46312": 62511,
  "46313": 62512,
  "46314": 62508,
  "46315": 62509,
  "46316": 62505,
  "46317": 62506,
  "46318": 62514,
  "46319": 62515,
  "46675": 62559,
  "46676": 62567,
  "46677": 62563,
  "46678": 62571,
  "46679": 62555,
  "46680": 62551,
  "46681": 62547,
  "46682": 62543,
  "46683": 62539,
  "46684": 62535,
  "46685": 62531,
  "46686": 62527,
  "46687": 62523,
  "46688": 62575,
  "46689": 62519,
  "52306": 62582,
  "52315": 62579,
  "52316": 62576,
  "56625": 62583,
  "56626": 62584,
  "56627": 62577,
  "56628": 62578,
  "56629": 62580,
  "56630": 62581,
  "62454": 45492,
  "62455": 46284,
  "62456": 46285,
  "62457": 45493,
  "62458": 46286,
  "62459": 46287,
  "62460": 45491,
  "62461": 46282,
  "62463": 45490,
  "62464": 46280,
  "62466": 46283,
  "62467": 46281,
  "62468": 45497,
  "62469": 46294,
  "62470": 46295,
  "62471": 45495,
  "62472": 46290,
  "62473": 46291,
  "62474": 45494,
  "62475": 46288,
  "62476": 46289,
  "62477": 45496,
  "62478": 46292,
  "62479": 46293,
  "62480": 45501,
  "62481": 46302,
  "62482": 46303,
  "62483": 45498,
  "62484": 46296,
  "62485": 46297,
  "62486": 45499,
  "62487": 46298,
  "62488": 46299,
  "62489": 45500,
  "62490": 46300,
  "62491": 46301,
  "62492": 45502,
  "62493": 46304,
  "62494": 46305,
  "62495": 45506,
  "62496": 46310,
  "62497": 46311,
  "62498": 45504,
  "62499": 46308,
  "62500": 46309,
  "62501": 45503,
  "62502": 46306,
  "62503": 46307,
  "62504": 45512,
  "62505": 46316,
  "62506": 46317,
  "62507": 45511,
  "62508": 46314,
  "62509": 46315,
  "62510": 45510,
  "62511": 46312,
  "62512": 46313,
  "62513": 45513,
  "62514": 46318,
  "62515": 46319,
  "62516": 1230,
  "62517": 17470,
  "62518": 17471,
  "62519": 46689,
  "62520": 1228,
  "62521": 17463,
  "62522": 17464,
  "62523": 46687,
  "62524": 1224,
  "62525": 17459,
  "62526": 17460,
  "62527": 46686,
  "62528": 18,
  "62529": 17455,
  "62530": 17456,
  "62531": 46685,
  "62532": 1227,
  "62533": 17867,
  "62534": 17868,
  "62535": 46684,
  "62536": 20,
  "62537": 17452,
  "62538": 17453,
  "62539": 46683,
  "62540": 1226,
  "62541": 17448,
  "62542": 17449,
  "62543": 46682,
  "62544": 1231,
  "62545": 17444,
  "62546": 17445,
  "62547": 46681,
  "62548": 21,
  "62549": 17440,
  "62550": 17441,
  "62551": 46680,
  "62552": 1229,
  "62553": 17865,
  "62554": 17866,
  "62555": 46679,
  "62556": 1232,
  "62557": 17436,
  "62558": 17437,
  "62559": 46675,
  "62560": 1225,
  "62561": 17432,
  "62562": 17433,
  "62563": 46677,
  "62564": 1223,
  "62565": 17428,
  "62566": 17429,
  "62567": 46676,
  "62568": 22,
  "62569": 17425,
  "62570": 17426,
  "62571": 46678,
  "62572": 19,
  "62573": 17466,
  "62574": 17467,
  "62575": 46688,
  "62576": 52316,
  "62577": 56627,
  "62578": 56628,
  "62579": 52315,
  "62580": 56629,
  "62581": 56630,
  "62582": 52306,
  "62583": 56625,
  "62584": 56626,
  "62586": 11396,
  "62587": 17869,
  "62588": 17870,
  "74521": 75275,
  "74522": 75276,
  "74523": 75277,
  "74524": 75278,
  "74525": 75279,
  "74526": 75280,
  "74527": 75281,
  "74528": 75282,
  "74529": 75283,
  "74530": 75284,
  "74531": 75285,
  "74532": 75286,
  "74533": 75287,
  "74534": 75288,
  "74535": 75289,
  "74536": 75290,
  "75275": 74521,
  "75276": 74522,
  "75277": 74523,
  "75278": 74524,
  "75279": 74525,
  "75280": 74526,
  "75281": 74527,
  "75282": 74528,
  "75283": 74529,
  "75284": 74530,
  "75285": 74531,
  "75286": 74532,
  "75287": 74533,
  "75288": 74534,
  "75289": 74535,
  "75290": 74536,
  "81900": 82300,
  "81901": 82301,
  "81902": 82302,
  "81903": 82303,
  "81975": 82316,
  "81976": 82317,
  "81977": 82318,
  "81978": 82319,
  "82016": 82304,
  "82017": 82305,
  "82018": 82306,
  "82019": 82307,
  "82163": 82312,
  "82164": 82313,
  "82165": 82314,
  "82166": 82315,
  "82205": 82308,
  "82206": 82309,
  "82207": 82310,
  "82208": 82311,
  "82300": 81900,
  "82301": 81901,
  "82302": 81902,
  "82303": 81903,
  "82304": 82016,
  "82305": 82017,
  "82306": 82018,
  "82307": 82019,
  "82308": 82205,
  "82309": 82206,
  "82310": 82207,
  "82311": 82208,
  "82312": 82163,
  "82313": 82164,
  "82314": 82165,
  "82315": 82166,
  "82316": 81975,
  "82317": 81976,
  "82318": 81977,
  "82319": 81978,
  "92371": 92372,
  "92372": 92371,
  "92373": 92374,
  "92374": 92373,
  "92565": 92818,
  "92566": 92819,
  "92567": 92820,
  "92568": 92821,
  "92818": 92565,
  "92819": 92566,
  "92820": 92567,
  "92821": 92568,
  "96286": 96291,
  "96288": 96292,
  "96289": 96293,
  "96290": 96294,
  "96291": 96286,
  "96292": 96288,
  "96293": 96289,
  "96294": 96290,
  "97559": 97564,
  "97560": 97566,
  "97561": 97569,
  "97562": 97570,
  "97564": 97559,
  "97566": 97560,
  "97569": 97561,
  "97570": 97562
};

export const REFINERY_SDE_ITEMS: readonly RefineryCatalogItem[] = [
  {
    "name": "Arkonor",
    "baseName": "Arkonor",
    "typeId": 22,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3200,
      "Mexallon": 1200,
      "Megacyte": 120
    }
  },
  {
    "name": "Compressed Arkonor",
    "baseName": "Arkonor",
    "typeId": 62568,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3200,
      "Mexallon": 1200,
      "Megacyte": 120
    }
  },
  {
    "name": "Arkonor II-Grade",
    "baseName": "Arkonor",
    "typeId": 17425,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3360,
      "Mexallon": 1260,
      "Megacyte": 126
    }
  },
  {
    "name": "Compressed Arkonor II-Grade",
    "baseName": "Arkonor",
    "typeId": 62569,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3360,
      "Mexallon": 1260,
      "Megacyte": 126
    }
  },
  {
    "name": "Arkonor III-Grade",
    "baseName": "Arkonor",
    "typeId": 17426,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3520,
      "Mexallon": 1320,
      "Megacyte": 132
    }
  },
  {
    "name": "Compressed Arkonor III-Grade",
    "baseName": "Arkonor",
    "typeId": 62570,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3520,
      "Mexallon": 1320,
      "Megacyte": 132
    }
  },
  {
    "name": "Arkonor IV-Grade",
    "baseName": "Arkonor",
    "typeId": 46678,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3680,
      "Mexallon": 1380,
      "Megacyte": 138
    }
  },
  {
    "name": "Compressed Arkonor IV-Grade",
    "baseName": "Arkonor",
    "typeId": 62571,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3680,
      "Mexallon": 1380,
      "Megacyte": 138
    }
  },
  {
    "name": "Bistot",
    "baseName": "Bistot",
    "typeId": 1223,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3200,
      "Mexallon": 1200,
      "Zydrine": 160
    }
  },
  {
    "name": "Compressed Bistot",
    "baseName": "Bistot",
    "typeId": 62564,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3200,
      "Mexallon": 1200,
      "Zydrine": 160
    }
  },
  {
    "name": "Bistot II-Grade",
    "baseName": "Bistot",
    "typeId": 17428,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3360,
      "Mexallon": 1260,
      "Zydrine": 168
    }
  },
  {
    "name": "Compressed Bistot II-Grade",
    "baseName": "Bistot",
    "typeId": 62565,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3360,
      "Mexallon": 1260,
      "Zydrine": 168
    }
  },
  {
    "name": "Bistot III-Grade",
    "baseName": "Bistot",
    "typeId": 17429,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3520,
      "Mexallon": 1320,
      "Zydrine": 176
    }
  },
  {
    "name": "Compressed Bistot III-Grade",
    "baseName": "Bistot",
    "typeId": 62566,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3520,
      "Mexallon": 1320,
      "Zydrine": 176
    }
  },
  {
    "name": "Bistot IV-Grade",
    "baseName": "Bistot",
    "typeId": 46676,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 3680,
      "Mexallon": 1380,
      "Zydrine": 184
    }
  },
  {
    "name": "Compressed Bistot IV-Grade",
    "baseName": "Bistot",
    "typeId": 62567,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 3680,
      "Mexallon": 1380,
      "Zydrine": 184
    }
  },
  {
    "name": "Crokite",
    "baseName": "Crokite",
    "typeId": 1225,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 800,
      "Mexallon": 2000,
      "Nocxium": 800
    }
  },
  {
    "name": "Compressed Crokite",
    "baseName": "Crokite",
    "typeId": 62560,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 800,
      "Mexallon": 2000,
      "Nocxium": 800
    }
  },
  {
    "name": "Crokite II-Grade",
    "baseName": "Crokite",
    "typeId": 17432,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 840,
      "Mexallon": 2100,
      "Nocxium": 840
    }
  },
  {
    "name": "Compressed Crokite II-Grade",
    "baseName": "Crokite",
    "typeId": 62561,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 840,
      "Mexallon": 2100,
      "Nocxium": 840
    }
  },
  {
    "name": "Crokite III-Grade",
    "baseName": "Crokite",
    "typeId": 17433,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 880,
      "Mexallon": 2200,
      "Nocxium": 880
    }
  },
  {
    "name": "Compressed Crokite III-Grade",
    "baseName": "Crokite",
    "typeId": 62562,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 880,
      "Mexallon": 2200,
      "Nocxium": 880
    }
  },
  {
    "name": "Crokite IV-Grade",
    "baseName": "Crokite",
    "typeId": 46677,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Pyerite": 920,
      "Mexallon": 2300,
      "Nocxium": 920
    }
  },
  {
    "name": "Compressed Crokite IV-Grade",
    "baseName": "Crokite",
    "typeId": 62563,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Pyerite": 920,
      "Mexallon": 2300,
      "Nocxium": 920
    }
  },
  {
    "name": "Dark Ochre",
    "baseName": "Dark Ochre",
    "typeId": 1232,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 8,
    "yieldsPerBatch": {
      "Mexallon": 1360,
      "Isogen": 1200,
      "Nocxium": 320
    }
  },
  {
    "name": "Compressed Dark Ochre",
    "baseName": "Dark Ochre",
    "typeId": 62556,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.08,
    "yieldsPerBatch": {
      "Mexallon": 1360,
      "Isogen": 1200,
      "Nocxium": 320
    }
  },
  {
    "name": "Dark Ochre II-Grade",
    "baseName": "Dark Ochre",
    "typeId": 17436,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 8,
    "yieldsPerBatch": {
      "Mexallon": 1428,
      "Isogen": 1260,
      "Nocxium": 336
    }
  },
  {
    "name": "Compressed Dark Ochre II-Grade",
    "baseName": "Dark Ochre",
    "typeId": 62557,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.08,
    "yieldsPerBatch": {
      "Mexallon": 1428,
      "Isogen": 1260,
      "Nocxium": 336
    }
  },
  {
    "name": "Dark Ochre III-Grade",
    "baseName": "Dark Ochre",
    "typeId": 17437,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 8,
    "yieldsPerBatch": {
      "Mexallon": 1496,
      "Isogen": 1320,
      "Nocxium": 352
    }
  },
  {
    "name": "Compressed Dark Ochre III-Grade",
    "baseName": "Dark Ochre",
    "typeId": 62558,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.08,
    "yieldsPerBatch": {
      "Mexallon": 1496,
      "Isogen": 1320,
      "Nocxium": 352
    }
  },
  {
    "name": "Dark Ochre IV-Grade",
    "baseName": "Dark Ochre",
    "typeId": 46675,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 8,
    "yieldsPerBatch": {
      "Mexallon": 1564,
      "Isogen": 1380,
      "Nocxium": 368
    }
  },
  {
    "name": "Compressed Dark Ochre IV-Grade",
    "baseName": "Dark Ochre",
    "typeId": 62559,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.08,
    "yieldsPerBatch": {
      "Mexallon": 1564,
      "Isogen": 1380,
      "Nocxium": 368
    }
  },
  {
    "name": "Gneiss",
    "baseName": "Gneiss",
    "typeId": 1229,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Pyerite": 2000,
      "Mexallon": 1500,
      "Isogen": 800
    }
  },
  {
    "name": "Compressed Gneiss",
    "baseName": "Gneiss",
    "typeId": 62552,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Pyerite": 2000,
      "Mexallon": 1500,
      "Isogen": 800
    }
  },
  {
    "name": "Gneiss II-Grade",
    "baseName": "Gneiss",
    "typeId": 17865,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Pyerite": 2100,
      "Mexallon": 1575,
      "Isogen": 840
    }
  },
  {
    "name": "Compressed Gneiss II-Grade",
    "baseName": "Gneiss",
    "typeId": 62553,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Pyerite": 2100,
      "Mexallon": 1575,
      "Isogen": 840
    }
  },
  {
    "name": "Gneiss III-Grade",
    "baseName": "Gneiss",
    "typeId": 17866,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Pyerite": 2200,
      "Mexallon": 1650,
      "Isogen": 880
    }
  },
  {
    "name": "Compressed Gneiss III-Grade",
    "baseName": "Gneiss",
    "typeId": 62554,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Pyerite": 2200,
      "Mexallon": 1650,
      "Isogen": 880
    }
  },
  {
    "name": "Gneiss IV-Grade",
    "baseName": "Gneiss",
    "typeId": 46679,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Pyerite": 2300,
      "Mexallon": 1725,
      "Isogen": 920
    }
  },
  {
    "name": "Compressed Gneiss IV-Grade",
    "baseName": "Gneiss",
    "typeId": 62555,
    "category": "asteroid",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Pyerite": 2300,
      "Mexallon": 1725,
      "Isogen": 920
    }
  },
  {
    "name": "Hedbergite",
    "baseName": "Hedbergite",
    "typeId": 21,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Pyerite": 450,
      "Nocxium": 120
    }
  },
  {
    "name": "Compressed Hedbergite",
    "baseName": "Hedbergite",
    "typeId": 62548,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Pyerite": 450,
      "Nocxium": 120
    }
  },
  {
    "name": "Hedbergite II-Grade",
    "baseName": "Hedbergite",
    "typeId": 17440,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Pyerite": 473,
      "Nocxium": 126
    }
  },
  {
    "name": "Compressed Hedbergite II-Grade",
    "baseName": "Hedbergite",
    "typeId": 62549,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Pyerite": 473,
      "Nocxium": 126
    }
  },
  {
    "name": "Hedbergite III-Grade",
    "baseName": "Hedbergite",
    "typeId": 17441,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Pyerite": 495,
      "Nocxium": 132
    }
  },
  {
    "name": "Compressed Hedbergite III-Grade",
    "baseName": "Hedbergite",
    "typeId": 62550,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Pyerite": 495,
      "Nocxium": 132
    }
  },
  {
    "name": "Hedbergite IV-Grade",
    "baseName": "Hedbergite",
    "typeId": 46680,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Pyerite": 518,
      "Nocxium": 138
    }
  },
  {
    "name": "Compressed Hedbergite IV-Grade",
    "baseName": "Hedbergite",
    "typeId": 62551,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Pyerite": 518,
      "Nocxium": 138
    }
  },
  {
    "name": "Hemorphite",
    "baseName": "Hemorphite",
    "typeId": 1231,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Isogen": 240,
      "Nocxium": 90
    }
  },
  {
    "name": "Compressed Hemorphite",
    "baseName": "Hemorphite",
    "typeId": 62544,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Isogen": 240,
      "Nocxium": 90
    }
  },
  {
    "name": "Hemorphite II-Grade",
    "baseName": "Hemorphite",
    "typeId": 17444,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Isogen": 252,
      "Nocxium": 95
    }
  },
  {
    "name": "Compressed Hemorphite II-Grade",
    "baseName": "Hemorphite",
    "typeId": 62545,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Isogen": 252,
      "Nocxium": 95
    }
  },
  {
    "name": "Hemorphite III-Grade",
    "baseName": "Hemorphite",
    "typeId": 17445,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Isogen": 264,
      "Nocxium": 99
    }
  },
  {
    "name": "Compressed Hemorphite III-Grade",
    "baseName": "Hemorphite",
    "typeId": 62546,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Isogen": 264,
      "Nocxium": 99
    }
  },
  {
    "name": "Hemorphite IV-Grade",
    "baseName": "Hemorphite",
    "typeId": 46681,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 3,
    "yieldsPerBatch": {
      "Isogen": 276,
      "Nocxium": 104
    }
  },
  {
    "name": "Compressed Hemorphite IV-Grade",
    "baseName": "Hemorphite",
    "typeId": 62547,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.03,
    "yieldsPerBatch": {
      "Isogen": 276,
      "Nocxium": 104
    }
  },
  {
    "name": "Jaspet",
    "baseName": "Jaspet",
    "typeId": 1226,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 2,
    "yieldsPerBatch": {
      "Mexallon": 150,
      "Nocxium": 50
    }
  },
  {
    "name": "Compressed Jaspet",
    "baseName": "Jaspet",
    "typeId": 62540,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.02,
    "yieldsPerBatch": {
      "Mexallon": 150,
      "Nocxium": 50
    }
  },
  {
    "name": "Jaspet II-Grade",
    "baseName": "Jaspet",
    "typeId": 17448,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 2,
    "yieldsPerBatch": {
      "Mexallon": 158,
      "Nocxium": 53
    }
  },
  {
    "name": "Compressed Jaspet II-Grade",
    "baseName": "Jaspet",
    "typeId": 62541,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.02,
    "yieldsPerBatch": {
      "Mexallon": 158,
      "Nocxium": 53
    }
  },
  {
    "name": "Jaspet III-Grade",
    "baseName": "Jaspet",
    "typeId": 17449,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 2,
    "yieldsPerBatch": {
      "Mexallon": 165,
      "Nocxium": 55
    }
  },
  {
    "name": "Compressed Jaspet III-Grade",
    "baseName": "Jaspet",
    "typeId": 62542,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.02,
    "yieldsPerBatch": {
      "Mexallon": 165,
      "Nocxium": 55
    }
  },
  {
    "name": "Jaspet IV-Grade",
    "baseName": "Jaspet",
    "typeId": 46682,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 2,
    "yieldsPerBatch": {
      "Mexallon": 173,
      "Nocxium": 58
    }
  },
  {
    "name": "Compressed Jaspet IV-Grade",
    "baseName": "Jaspet",
    "typeId": 62543,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.02,
    "yieldsPerBatch": {
      "Mexallon": 173,
      "Nocxium": 58
    }
  },
  {
    "name": "Kernite",
    "baseName": "Kernite",
    "typeId": 20,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Mexallon": 60,
      "Isogen": 120
    }
  },
  {
    "name": "Compressed Kernite",
    "baseName": "Kernite",
    "typeId": 62536,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Mexallon": 60,
      "Isogen": 120
    }
  },
  {
    "name": "Kernite II-Grade",
    "baseName": "Kernite",
    "typeId": 17452,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Mexallon": 63,
      "Isogen": 126
    }
  },
  {
    "name": "Compressed Kernite II-Grade",
    "baseName": "Kernite",
    "typeId": 62537,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Mexallon": 63,
      "Isogen": 126
    }
  },
  {
    "name": "Kernite III-Grade",
    "baseName": "Kernite",
    "typeId": 17453,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Mexallon": 66,
      "Isogen": 132
    }
  },
  {
    "name": "Compressed Kernite III-Grade",
    "baseName": "Kernite",
    "typeId": 62538,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Mexallon": 66,
      "Isogen": 132
    }
  },
  {
    "name": "Kernite IV-Grade",
    "baseName": "Kernite",
    "typeId": 46683,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Mexallon": 69,
      "Isogen": 138
    }
  },
  {
    "name": "Compressed Kernite IV-Grade",
    "baseName": "Kernite",
    "typeId": 62539,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Mexallon": 69,
      "Isogen": 138
    }
  },
  {
    "name": "Mercoxit",
    "baseName": "Mercoxit",
    "typeId": 11396,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 40,
    "yieldsPerBatch": {
      "Morphite": 140
    }
  },
  {
    "name": "Compressed Mercoxit",
    "baseName": "Mercoxit",
    "typeId": 62586,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.4,
    "yieldsPerBatch": {
      "Morphite": 140
    }
  },
  {
    "name": "Mercoxit II-Grade",
    "baseName": "Mercoxit",
    "typeId": 17869,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 40,
    "yieldsPerBatch": {
      "Morphite": 147
    }
  },
  {
    "name": "Compressed Mercoxit II-Grade",
    "baseName": "Mercoxit",
    "typeId": 62587,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.4,
    "yieldsPerBatch": {
      "Morphite": 147
    }
  },
  {
    "name": "Mercoxit III-Grade",
    "baseName": "Mercoxit",
    "typeId": 17870,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 40,
    "yieldsPerBatch": {
      "Morphite": 154
    }
  },
  {
    "name": "Compressed Mercoxit III-Grade",
    "baseName": "Mercoxit",
    "typeId": 62588,
    "category": "asteroid",
    "skillGroup": "mercoxit",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.4,
    "yieldsPerBatch": {
      "Morphite": 154
    }
  },
  {
    "name": "Omber",
    "baseName": "Omber",
    "typeId": 1227,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Pyerite": 90,
      "Isogen": 75
    }
  },
  {
    "name": "Compressed Omber",
    "baseName": "Omber",
    "typeId": 62532,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Pyerite": 90,
      "Isogen": 75
    }
  },
  {
    "name": "Omber II-Grade",
    "baseName": "Omber",
    "typeId": 17867,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Pyerite": 95,
      "Isogen": 79
    }
  },
  {
    "name": "Compressed Omber II-Grade",
    "baseName": "Omber",
    "typeId": 62533,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Pyerite": 95,
      "Isogen": 79
    }
  },
  {
    "name": "Omber III-Grade",
    "baseName": "Omber",
    "typeId": 17868,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Pyerite": 99,
      "Isogen": 83
    }
  },
  {
    "name": "Compressed Omber III-Grade",
    "baseName": "Omber",
    "typeId": 62534,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Pyerite": 99,
      "Isogen": 83
    }
  },
  {
    "name": "Omber IV-Grade",
    "baseName": "Omber",
    "typeId": 46684,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Pyerite": 104,
      "Isogen": 86
    }
  },
  {
    "name": "Compressed Omber IV-Grade",
    "baseName": "Omber",
    "typeId": 62535,
    "category": "asteroid",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Pyerite": 104,
      "Isogen": 86
    }
  },
  {
    "name": "Plagioclase",
    "baseName": "Plagioclase",
    "typeId": 18,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.35,
    "yieldsPerBatch": {
      "Tritanium": 175,
      "Mexallon": 70
    }
  },
  {
    "name": "Compressed Plagioclase",
    "baseName": "Plagioclase",
    "typeId": 62528,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.0035,
    "yieldsPerBatch": {
      "Tritanium": 175,
      "Mexallon": 70
    }
  },
  {
    "name": "Plagioclase II-Grade",
    "baseName": "Plagioclase",
    "typeId": 17455,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.35,
    "yieldsPerBatch": {
      "Tritanium": 184,
      "Mexallon": 74
    }
  },
  {
    "name": "Compressed Plagioclase II-Grade",
    "baseName": "Plagioclase",
    "typeId": 62529,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.0035,
    "yieldsPerBatch": {
      "Tritanium": 184,
      "Mexallon": 74
    }
  },
  {
    "name": "Plagioclase III-Grade",
    "baseName": "Plagioclase",
    "typeId": 17456,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.35,
    "yieldsPerBatch": {
      "Tritanium": 193,
      "Mexallon": 77
    }
  },
  {
    "name": "Compressed Plagioclase III-Grade",
    "baseName": "Plagioclase",
    "typeId": 62530,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.0035,
    "yieldsPerBatch": {
      "Tritanium": 193,
      "Mexallon": 77
    }
  },
  {
    "name": "Plagioclase IV-Grade",
    "baseName": "Plagioclase",
    "typeId": 46685,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.35,
    "yieldsPerBatch": {
      "Tritanium": 201,
      "Mexallon": 81
    }
  },
  {
    "name": "Compressed Plagioclase IV-Grade",
    "baseName": "Plagioclase",
    "typeId": 62531,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.0035,
    "yieldsPerBatch": {
      "Tritanium": 201,
      "Mexallon": 81
    }
  },
  {
    "name": "Pyroxeres 0-Grade",
    "baseName": "Pyroxeres",
    "typeId": 95395,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": -50,
    "batchSize": 100,
    "unitVolume": 0.3,
    "yieldsPerBatch": {
      "Pyerite": 45,
      "Mexallon": 15
    }
  },
  {
    "name": "Pyroxeres",
    "baseName": "Pyroxeres",
    "typeId": 1224,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.3,
    "yieldsPerBatch": {
      "Pyerite": 90,
      "Mexallon": 30
    }
  },
  {
    "name": "Compressed Pyroxeres",
    "baseName": "Pyroxeres",
    "typeId": 62524,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.003,
    "yieldsPerBatch": {
      "Pyerite": 90,
      "Mexallon": 30
    }
  },
  {
    "name": "Pyroxeres II-Grade",
    "baseName": "Pyroxeres",
    "typeId": 17459,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.3,
    "yieldsPerBatch": {
      "Pyerite": 95,
      "Mexallon": 32
    }
  },
  {
    "name": "Compressed Pyroxeres II-Grade",
    "baseName": "Pyroxeres",
    "typeId": 62525,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.003,
    "yieldsPerBatch": {
      "Pyerite": 95,
      "Mexallon": 32
    }
  },
  {
    "name": "Pyroxeres III-Grade",
    "baseName": "Pyroxeres",
    "typeId": 17460,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.3,
    "yieldsPerBatch": {
      "Pyerite": 99,
      "Mexallon": 33
    }
  },
  {
    "name": "Compressed Pyroxeres III-Grade",
    "baseName": "Pyroxeres",
    "typeId": 62526,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.003,
    "yieldsPerBatch": {
      "Pyerite": 99,
      "Mexallon": 33
    }
  },
  {
    "name": "Pyroxeres IV-Grade",
    "baseName": "Pyroxeres",
    "typeId": 46686,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.3,
    "yieldsPerBatch": {
      "Pyerite": 104,
      "Mexallon": 35
    }
  },
  {
    "name": "Compressed Pyroxeres IV-Grade",
    "baseName": "Pyroxeres",
    "typeId": 62527,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.003,
    "yieldsPerBatch": {
      "Pyerite": 104,
      "Mexallon": 35
    }
  },
  {
    "name": "Scordite 0-Grade",
    "baseName": "Scordite",
    "typeId": 92373,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": -50,
    "batchSize": 100,
    "unitVolume": 0.15,
    "yieldsPerBatch": {
      "Tritanium": 75,
      "Pyerite": 55
    }
  },
  {
    "name": "Compressed Scordite 0-Grade",
    "baseName": "Scordite",
    "typeId": 92374,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": -50,
    "batchSize": 100,
    "unitVolume": 0.0015,
    "yieldsPerBatch": {
      "Tritanium": 75,
      "Pyerite": 55
    }
  },
  {
    "name": "Scordite",
    "baseName": "Scordite",
    "typeId": 1228,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.15,
    "yieldsPerBatch": {
      "Tritanium": 150,
      "Pyerite": 110
    }
  },
  {
    "name": "Compressed Scordite",
    "baseName": "Scordite",
    "typeId": 62520,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.0015,
    "yieldsPerBatch": {
      "Tritanium": 150,
      "Pyerite": 110
    }
  },
  {
    "name": "Scordite II-Grade",
    "baseName": "Scordite",
    "typeId": 17463,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.15,
    "yieldsPerBatch": {
      "Tritanium": 158,
      "Pyerite": 114
    }
  },
  {
    "name": "Compressed Scordite II-Grade",
    "baseName": "Scordite",
    "typeId": 62521,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.0015,
    "yieldsPerBatch": {
      "Tritanium": 158,
      "Pyerite": 114
    }
  },
  {
    "name": "Scordite III-Grade",
    "baseName": "Scordite",
    "typeId": 17464,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.15,
    "yieldsPerBatch": {
      "Tritanium": 165,
      "Pyerite": 119
    }
  },
  {
    "name": "Compressed Scordite III-Grade",
    "baseName": "Scordite",
    "typeId": 62522,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.0015,
    "yieldsPerBatch": {
      "Tritanium": 165,
      "Pyerite": 119
    }
  },
  {
    "name": "Scordite IV-Grade",
    "baseName": "Scordite",
    "typeId": 46687,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.15,
    "yieldsPerBatch": {
      "Tritanium": 173,
      "Pyerite": 125
    }
  },
  {
    "name": "Compressed Scordite IV-Grade",
    "baseName": "Scordite",
    "typeId": 62523,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.0015,
    "yieldsPerBatch": {
      "Tritanium": 173,
      "Pyerite": 125
    }
  },
  {
    "name": "Spodumain",
    "baseName": "Spodumain",
    "typeId": 19,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 48000,
      "Isogen": 1000,
      "Nocxium": 160,
      "Zydrine": 80,
      "Megacyte": 40
    }
  },
  {
    "name": "Compressed Spodumain",
    "baseName": "Spodumain",
    "typeId": 62572,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 48000,
      "Isogen": 1000,
      "Nocxium": 160,
      "Zydrine": 80,
      "Megacyte": 40
    }
  },
  {
    "name": "Spodumain II-Grade",
    "baseName": "Spodumain",
    "typeId": 17466,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 50400,
      "Isogen": 1050,
      "Nocxium": 168,
      "Zydrine": 84,
      "Megacyte": 42
    }
  },
  {
    "name": "Compressed Spodumain II-Grade",
    "baseName": "Spodumain",
    "typeId": 62573,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 50400,
      "Isogen": 1050,
      "Nocxium": 168,
      "Zydrine": 84,
      "Megacyte": 42
    }
  },
  {
    "name": "Spodumain III-Grade",
    "baseName": "Spodumain",
    "typeId": 17467,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 52800,
      "Isogen": 1100,
      "Nocxium": 176,
      "Zydrine": 88,
      "Megacyte": 44
    }
  },
  {
    "name": "Compressed Spodumain III-Grade",
    "baseName": "Spodumain",
    "typeId": 62574,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 52800,
      "Isogen": 1100,
      "Nocxium": 176,
      "Zydrine": 88,
      "Megacyte": 44
    }
  },
  {
    "name": "Spodumain IV-Grade",
    "baseName": "Spodumain",
    "typeId": 46688,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 55200,
      "Isogen": 1150,
      "Nocxium": 184,
      "Zydrine": 92,
      "Megacyte": 46
    }
  },
  {
    "name": "Compressed Spodumain IV-Grade",
    "baseName": "Spodumain",
    "typeId": 62575,
    "category": "asteroid",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 55200,
      "Isogen": 1150,
      "Nocxium": 184,
      "Zydrine": 92,
      "Megacyte": 46
    }
  },
  {
    "name": "Veldspar 0-Grade",
    "baseName": "Veldspar",
    "typeId": 92371,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": -50,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tritanium": 200
    }
  },
  {
    "name": "Compressed Veldspar 0-Grade",
    "baseName": "Veldspar",
    "typeId": 92372,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": -50,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Tritanium": 200
    }
  },
  {
    "name": "Veldspar",
    "baseName": "Veldspar",
    "typeId": 1230,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tritanium": 400
    }
  },
  {
    "name": "Compressed Veldspar",
    "baseName": "Veldspar",
    "typeId": 62516,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Tritanium": 400
    }
  },
  {
    "name": "Veldspar II-Grade",
    "baseName": "Veldspar",
    "typeId": 17470,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tritanium": 420
    }
  },
  {
    "name": "Compressed Veldspar II-Grade",
    "baseName": "Veldspar",
    "typeId": 62517,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Tritanium": 420
    }
  },
  {
    "name": "Veldspar III-Grade",
    "baseName": "Veldspar",
    "typeId": 17471,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tritanium": 440
    }
  },
  {
    "name": "Compressed Veldspar III-Grade",
    "baseName": "Veldspar",
    "typeId": 62518,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Tritanium": 440
    }
  },
  {
    "name": "Veldspar IV-Grade",
    "baseName": "Veldspar",
    "typeId": 46689,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tritanium": 460
    }
  },
  {
    "name": "Compressed Veldspar IV-Grade",
    "baseName": "Veldspar",
    "typeId": 62519,
    "category": "asteroid",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Tritanium": 460
    }
  },
  {
    "name": "Griemeer",
    "baseName": "Griemeer",
    "typeId": 81975,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.8,
    "yieldsPerBatch": {
      "Tritanium": 250,
      "Isogen": 80
    }
  },
  {
    "name": "Compressed Griemeer",
    "baseName": "Griemeer",
    "typeId": 82316,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.008,
    "yieldsPerBatch": {
      "Tritanium": 250,
      "Isogen": 80
    }
  },
  {
    "name": "Griemeer II-Grade",
    "baseName": "Griemeer",
    "typeId": 81976,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.8,
    "yieldsPerBatch": {
      "Tritanium": 263,
      "Isogen": 84
    }
  },
  {
    "name": "Compressed Griemeer II-Grade",
    "baseName": "Griemeer",
    "typeId": 82317,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.008,
    "yieldsPerBatch": {
      "Tritanium": 263,
      "Isogen": 84
    }
  },
  {
    "name": "Griemeer III-Grade",
    "baseName": "Griemeer",
    "typeId": 81977,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.8,
    "yieldsPerBatch": {
      "Tritanium": 275,
      "Isogen": 88
    }
  },
  {
    "name": "Compressed Griemeer III-Grade",
    "baseName": "Griemeer",
    "typeId": 82318,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.008,
    "yieldsPerBatch": {
      "Tritanium": 275,
      "Isogen": 88
    }
  },
  {
    "name": "Griemeer IV-Grade",
    "baseName": "Griemeer",
    "typeId": 81978,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.8,
    "yieldsPerBatch": {
      "Tritanium": 288,
      "Isogen": 92
    }
  },
  {
    "name": "Compressed Griemeer IV-Grade",
    "baseName": "Griemeer",
    "typeId": 82319,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.008,
    "yieldsPerBatch": {
      "Tritanium": 288,
      "Isogen": 92
    }
  },
  {
    "name": "Hezorime",
    "baseName": "Hezorime",
    "typeId": 82163,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 2000,
      "Isogen": 120,
      "Zydrine": 60
    }
  },
  {
    "name": "Compressed Hezorime",
    "baseName": "Hezorime",
    "typeId": 82312,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 2000,
      "Isogen": 120,
      "Zydrine": 60
    }
  },
  {
    "name": "Hezorime II-Grade",
    "baseName": "Hezorime",
    "typeId": 82164,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 2100,
      "Isogen": 126,
      "Zydrine": 63
    }
  },
  {
    "name": "Compressed Hezorime II-Grade",
    "baseName": "Hezorime",
    "typeId": 82313,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 2100,
      "Isogen": 126,
      "Zydrine": 63
    }
  },
  {
    "name": "Hezorime III-Grade",
    "baseName": "Hezorime",
    "typeId": 82165,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 2200,
      "Isogen": 132,
      "Zydrine": 66
    }
  },
  {
    "name": "Compressed Hezorime III-Grade",
    "baseName": "Hezorime",
    "typeId": 82314,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 2200,
      "Isogen": 132,
      "Zydrine": 66
    }
  },
  {
    "name": "Hezorime IV-Grade",
    "baseName": "Hezorime",
    "typeId": 82166,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 2300,
      "Isogen": 138,
      "Zydrine": 69
    }
  },
  {
    "name": "Compressed Hezorime IV-Grade",
    "baseName": "Hezorime",
    "typeId": 82315,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 2300,
      "Isogen": 138,
      "Zydrine": 69
    }
  },
  {
    "name": "Kylixium",
    "baseName": "Kylixium",
    "typeId": 81900,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Tritanium": 300,
      "Pyerite": 200,
      "Mexallon": 550
    }
  },
  {
    "name": "Compressed Kylixium",
    "baseName": "Kylixium",
    "typeId": 82300,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Tritanium": 300,
      "Pyerite": 200,
      "Mexallon": 550
    }
  },
  {
    "name": "Kylixium II-Grade",
    "baseName": "Kylixium",
    "typeId": 81901,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Tritanium": 315,
      "Pyerite": 210,
      "Mexallon": 578
    }
  },
  {
    "name": "Compressed Kylixium II-Grade",
    "baseName": "Kylixium",
    "typeId": 82301,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Tritanium": 315,
      "Pyerite": 210,
      "Mexallon": 578
    }
  },
  {
    "name": "Kylixium III-Grade",
    "baseName": "Kylixium",
    "typeId": 81902,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Tritanium": 330,
      "Pyerite": 220,
      "Mexallon": 605
    }
  },
  {
    "name": "Compressed Kylixium III-Grade",
    "baseName": "Kylixium",
    "typeId": 82302,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Tritanium": 330,
      "Pyerite": 220,
      "Mexallon": 605
    }
  },
  {
    "name": "Kylixium IV-Grade",
    "baseName": "Kylixium",
    "typeId": 81903,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 1.2,
    "yieldsPerBatch": {
      "Tritanium": 345,
      "Pyerite": 230,
      "Mexallon": 633
    }
  },
  {
    "name": "Compressed Kylixium IV-Grade",
    "baseName": "Kylixium",
    "typeId": 82303,
    "category": "equinox",
    "skillGroup": "variegated",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.012,
    "yieldsPerBatch": {
      "Tritanium": 345,
      "Pyerite": 230,
      "Mexallon": 633
    }
  },
  {
    "name": "Nocxite",
    "baseName": "Nocxite",
    "typeId": 82016,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 4,
    "yieldsPerBatch": {
      "Tritanium": 900,
      "Pyerite": 150,
      "Nocxium": 105
    }
  },
  {
    "name": "Compressed Nocxite",
    "baseName": "Nocxite",
    "typeId": 82304,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.04,
    "yieldsPerBatch": {
      "Tritanium": 900,
      "Pyerite": 150,
      "Nocxium": 105
    }
  },
  {
    "name": "Nocxite II-Grade",
    "baseName": "Nocxite",
    "typeId": 82017,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 4,
    "yieldsPerBatch": {
      "Tritanium": 945,
      "Pyerite": 158,
      "Nocxium": 111
    }
  },
  {
    "name": "Compressed Nocxite II-Grade",
    "baseName": "Nocxite",
    "typeId": 82305,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.04,
    "yieldsPerBatch": {
      "Tritanium": 945,
      "Pyerite": 158,
      "Nocxium": 111
    }
  },
  {
    "name": "Nocxite III-Grade",
    "baseName": "Nocxite",
    "typeId": 82018,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 4,
    "yieldsPerBatch": {
      "Tritanium": 990,
      "Pyerite": 165,
      "Nocxium": 116
    }
  },
  {
    "name": "Compressed Nocxite III-Grade",
    "baseName": "Nocxite",
    "typeId": 82306,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.04,
    "yieldsPerBatch": {
      "Tritanium": 990,
      "Pyerite": 165,
      "Nocxium": 116
    }
  },
  {
    "name": "Nocxite IV-Grade",
    "baseName": "Nocxite",
    "typeId": 82019,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 4,
    "yieldsPerBatch": {
      "Tritanium": 1035,
      "Pyerite": 173,
      "Nocxium": 121
    }
  },
  {
    "name": "Compressed Nocxite IV-Grade",
    "baseName": "Nocxite",
    "typeId": 82307,
    "category": "equinox",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.04,
    "yieldsPerBatch": {
      "Tritanium": 1035,
      "Pyerite": 173,
      "Nocxium": 121
    }
  },
  {
    "name": "Ueganite",
    "baseName": "Ueganite",
    "typeId": 82205,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 800,
      "Megacyte": 40
    }
  },
  {
    "name": "Compressed Ueganite",
    "baseName": "Ueganite",
    "typeId": 82308,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 800,
      "Megacyte": 40
    }
  },
  {
    "name": "Ueganite II-Grade",
    "baseName": "Ueganite",
    "typeId": 82206,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 840,
      "Megacyte": 42
    }
  },
  {
    "name": "Compressed Ueganite II-Grade",
    "baseName": "Ueganite",
    "typeId": 82309,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 840,
      "Megacyte": 42
    }
  },
  {
    "name": "Ueganite III-Grade",
    "baseName": "Ueganite",
    "typeId": 82207,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 880,
      "Megacyte": 44
    }
  },
  {
    "name": "Compressed Ueganite III-Grade",
    "baseName": "Ueganite",
    "typeId": 82310,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 880,
      "Megacyte": 44
    }
  },
  {
    "name": "Ueganite IV-Grade",
    "baseName": "Ueganite",
    "typeId": 82208,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 5,
    "yieldsPerBatch": {
      "Tritanium": 920,
      "Megacyte": 46
    }
  },
  {
    "name": "Compressed Ueganite IV-Grade",
    "baseName": "Ueganite",
    "typeId": 82311,
    "category": "equinox",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.05,
    "yieldsPerBatch": {
      "Tritanium": 920,
      "Megacyte": 46
    }
  },
  {
    "name": "Bezdnacine",
    "baseName": "Bezdnacine",
    "typeId": 52316,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Isogen": 4800,
      "Megacyte": 128
    }
  },
  {
    "name": "Compressed Bezdnacine",
    "baseName": "Bezdnacine",
    "typeId": 62576,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Isogen": 4800,
      "Megacyte": 128
    }
  },
  {
    "name": "Bezdnacine II-Grade",
    "baseName": "Bezdnacine",
    "typeId": 56627,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Isogen": 5040,
      "Megacyte": 134
    }
  },
  {
    "name": "Compressed Bezdnacine II-Grade",
    "baseName": "Bezdnacine",
    "typeId": 62577,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Isogen": 5040,
      "Megacyte": 134
    }
  },
  {
    "name": "Bezdnacine III-Grade",
    "baseName": "Bezdnacine",
    "typeId": 56628,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Isogen": 5280,
      "Megacyte": 141
    }
  },
  {
    "name": "Compressed Bezdnacine III-Grade",
    "baseName": "Bezdnacine",
    "typeId": 62578,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Isogen": 5280,
      "Megacyte": 141
    }
  },
  {
    "name": "Ducinium",
    "baseName": "Ducinium",
    "typeId": 74533,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Megacyte": 170
    }
  },
  {
    "name": "Compressed Ducinium",
    "baseName": "Ducinium",
    "typeId": 75287,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Megacyte": 170
    }
  },
  {
    "name": "Ducinium II-Grade",
    "baseName": "Ducinium",
    "typeId": 74534,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Megacyte": 179
    }
  },
  {
    "name": "Compressed Ducinium II-Grade",
    "baseName": "Ducinium",
    "typeId": 75288,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Megacyte": 179
    }
  },
  {
    "name": "Ducinium III-Grade",
    "baseName": "Ducinium",
    "typeId": 74535,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Megacyte": 187
    }
  },
  {
    "name": "Compressed Ducinium III-Grade",
    "baseName": "Ducinium",
    "typeId": 75289,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Megacyte": 187
    }
  },
  {
    "name": "Ducinium IV-Grade",
    "baseName": "Ducinium",
    "typeId": 74536,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Megacyte": 196
    }
  },
  {
    "name": "Compressed Ducinium IV-Grade",
    "baseName": "Ducinium",
    "typeId": 75290,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Megacyte": 196
    }
  },
  {
    "name": "Eifyrium",
    "baseName": "Eifyrium",
    "typeId": 74529,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Zydrine": 266
    }
  },
  {
    "name": "Compressed Eifyrium",
    "baseName": "Eifyrium",
    "typeId": 75283,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Zydrine": 266
    }
  },
  {
    "name": "Eifyrium II-Grade",
    "baseName": "Eifyrium",
    "typeId": 74530,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Zydrine": 279
    }
  },
  {
    "name": "Compressed Eifyrium II-Grade",
    "baseName": "Eifyrium",
    "typeId": 75284,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Zydrine": 279
    }
  },
  {
    "name": "Eifyrium III-Grade",
    "baseName": "Eifyrium",
    "typeId": 74531,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Zydrine": 293
    }
  },
  {
    "name": "Compressed Eifyrium III-Grade",
    "baseName": "Eifyrium",
    "typeId": 75285,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Zydrine": 293
    }
  },
  {
    "name": "Eifyrium IV-Grade",
    "baseName": "Eifyrium",
    "typeId": 74532,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Zydrine": 306
    }
  },
  {
    "name": "Compressed Eifyrium IV-Grade",
    "baseName": "Eifyrium",
    "typeId": 75286,
    "category": "a0_abyssal",
    "skillGroup": "complex",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Zydrine": 306
    }
  },
  {
    "name": "Flawed Kangite",
    "baseName": "Kangite",
    "typeId": 92568,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Kangite": 10
    }
  },
  {
    "name": "Kangite X-Grade",
    "baseName": "Kangite",
    "typeId": 97562,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Kangite": 90
    }
  },
  {
    "name": "Kangite Z-Grade",
    "baseName": "Kangite",
    "typeId": 96290,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Kangite": 225
    }
  },
  {
    "name": "Compressed Flawed Kangite",
    "baseName": "Kangite",
    "typeId": 92821,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Kangite": 10
    }
  },
  {
    "name": "Compressed Kangite X-Grade",
    "baseName": "Kangite",
    "typeId": 97570,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Kangite": 90
    }
  },
  {
    "name": "Compressed Kangite Z-Grade",
    "baseName": "Kangite",
    "typeId": 96294,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Kangite": 225
    }
  },
  {
    "name": "Flawed Moissanite",
    "baseName": "Moissanite",
    "typeId": 92567,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Moissanite": 10
    }
  },
  {
    "name": "Moissanite X-Grade",
    "baseName": "Moissanite",
    "typeId": 97561,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Moissanite": 90
    }
  },
  {
    "name": "Moissanite Z-Grade",
    "baseName": "Moissanite",
    "typeId": 96289,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Moissanite": 225
    }
  },
  {
    "name": "Compressed Flawed Moissanite",
    "baseName": "Moissanite",
    "typeId": 92820,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Moissanite": 10
    }
  },
  {
    "name": "Compressed Moissanite X-Grade",
    "baseName": "Moissanite",
    "typeId": 97569,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Moissanite": 90
    }
  },
  {
    "name": "Compressed Moissanite Z-Grade",
    "baseName": "Moissanite",
    "typeId": 96293,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Moissanite": 225
    }
  },
  {
    "name": "Mordunium",
    "baseName": "Mordunium",
    "typeId": 74521,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 97
    }
  },
  {
    "name": "Compressed Mordunium",
    "baseName": "Mordunium",
    "typeId": 75275,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Pyerite": 97
    }
  },
  {
    "name": "Mordunium II-Grade",
    "baseName": "Mordunium",
    "typeId": 74522,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 101
    }
  },
  {
    "name": "Compressed Mordunium II-Grade",
    "baseName": "Mordunium",
    "typeId": 75276,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Pyerite": 101
    }
  },
  {
    "name": "Mordunium III-Grade",
    "baseName": "Mordunium",
    "typeId": 74523,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 107
    }
  },
  {
    "name": "Compressed Mordunium III-Grade",
    "baseName": "Mordunium",
    "typeId": 75277,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Pyerite": 107
    }
  },
  {
    "name": "Mordunium IV-Grade",
    "baseName": "Mordunium",
    "typeId": 74524,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 112
    }
  },
  {
    "name": "Compressed Mordunium IV-Grade",
    "baseName": "Mordunium",
    "typeId": 75278,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.001,
    "yieldsPerBatch": {
      "Pyerite": 112
    }
  },
  {
    "name": "Flawed Polycrase",
    "baseName": "Polycrase",
    "typeId": 92566,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Polycrase": 10
    }
  },
  {
    "name": "Polycrase X-Grade",
    "baseName": "Polycrase",
    "typeId": 97560,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Polycrase": 90
    }
  },
  {
    "name": "Polycrase Z-Grade",
    "baseName": "Polycrase",
    "typeId": 96288,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Polycrase": 225
    }
  },
  {
    "name": "Compressed Flawed Polycrase",
    "baseName": "Polycrase",
    "typeId": 92819,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Polycrase": 10
    }
  },
  {
    "name": "Compressed Polycrase X-Grade",
    "baseName": "Polycrase",
    "typeId": 97566,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Polycrase": 90
    }
  },
  {
    "name": "Compressed Polycrase Z-Grade",
    "baseName": "Polycrase",
    "typeId": 96292,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Polycrase": 225
    }
  },
  {
    "name": "Nesosilicate Rakovene",
    "baseName": "Rakovene",
    "typeId": 76373,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.5,
    "yieldsPerBatch": {
      "Tritanium": 1500,
      "Isogen": 120,
      "Zydrine": 7,
      "Neo-Jadarite": 65
    }
  },
  {
    "name": "Rakovene",
    "baseName": "Rakovene",
    "typeId": 52315,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Isogen": 3200,
      "Zydrine": 200
    }
  },
  {
    "name": "Compressed Rakovene",
    "baseName": "Rakovene",
    "typeId": 62579,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Isogen": 3200,
      "Zydrine": 200
    }
  },
  {
    "name": "Rakovene II-Grade",
    "baseName": "Rakovene",
    "typeId": 56629,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Isogen": 3360,
      "Zydrine": 210
    }
  },
  {
    "name": "Compressed Rakovene II-Grade",
    "baseName": "Rakovene",
    "typeId": 62580,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Isogen": 3360,
      "Zydrine": 210
    }
  },
  {
    "name": "Rakovene III-Grade",
    "baseName": "Rakovene",
    "typeId": 56630,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Isogen": 3520,
      "Zydrine": 220
    }
  },
  {
    "name": "Compressed Rakovene III-Grade",
    "baseName": "Rakovene",
    "typeId": 62581,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Isogen": 3520,
      "Zydrine": 220
    }
  },
  {
    "name": "Flawed Raspite",
    "baseName": "Raspite",
    "typeId": 92565,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Raspite": 10
    }
  },
  {
    "name": "Raspite X-Grade",
    "baseName": "Raspite",
    "typeId": 97559,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Raspite": 90
    }
  },
  {
    "name": "Raspite Z-Grade",
    "baseName": "Raspite",
    "typeId": 96286,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 1,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Raspite": 225
    }
  },
  {
    "name": "Compressed Flawed Raspite",
    "baseName": "Raspite",
    "typeId": 92818,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Flawed Crystalline Raspite": 10
    }
  },
  {
    "name": "Compressed Raspite X-Grade",
    "baseName": "Raspite",
    "typeId": 97564,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Tritanium": 1000,
      "Pyerite": 750,
      "Aberrant Raspite": 90
    }
  },
  {
    "name": "Compressed Raspite Z-Grade",
    "baseName": "Raspite",
    "typeId": 96291,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.01,
    "yieldsPerBatch": {
      "Mexallon": 75,
      "Nocxium": 25,
      "Aberrant Raspite": 225
    }
  },
  {
    "name": "Talassonite",
    "baseName": "Talassonite",
    "typeId": 52306,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Nocxium": 960,
      "Megacyte": 32
    }
  },
  {
    "name": "Compressed Talassonite",
    "baseName": "Talassonite",
    "typeId": 62582,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 40000,
      "Nocxium": 960,
      "Megacyte": 32
    }
  },
  {
    "name": "Talassonite II-Grade",
    "baseName": "Talassonite",
    "typeId": 56625,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Nocxium": 1008,
      "Megacyte": 34
    }
  },
  {
    "name": "Compressed Talassonite II-Grade",
    "baseName": "Talassonite",
    "typeId": 62583,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 42000,
      "Nocxium": 1008,
      "Megacyte": 34
    }
  },
  {
    "name": "Talassonite III-Grade",
    "baseName": "Talassonite",
    "typeId": 56626,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Nocxium": 1056,
      "Megacyte": 35
    }
  },
  {
    "name": "Compressed Talassonite III-Grade",
    "baseName": "Talassonite",
    "typeId": 62584,
    "category": "a0_abyssal",
    "skillGroup": "abyssal",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.16,
    "yieldsPerBatch": {
      "Tritanium": 44000,
      "Nocxium": 1056,
      "Megacyte": 35
    }
  },
  {
    "name": "Tyranite",
    "baseName": "Tyranite",
    "typeId": 88105,
    "category": "a0_abyssal",
    "skillGroup": "simple",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Eleutrium": 1035
    }
  },
  {
    "name": "Ytirium",
    "baseName": "Ytirium",
    "typeId": 74525,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Isogen": 240
    }
  },
  {
    "name": "Compressed Ytirium",
    "baseName": "Ytirium",
    "typeId": 75279,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Isogen": 240
    }
  },
  {
    "name": "Ytirium II-Grade",
    "baseName": "Ytirium",
    "typeId": 74526,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Isogen": 252
    }
  },
  {
    "name": "Compressed Ytirium II-Grade",
    "baseName": "Ytirium",
    "typeId": 75280,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 5,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Isogen": 252
    }
  },
  {
    "name": "Ytirium III-Grade",
    "baseName": "Ytirium",
    "typeId": 74527,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Isogen": 264
    }
  },
  {
    "name": "Compressed Ytirium III-Grade",
    "baseName": "Ytirium",
    "typeId": 75281,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 10,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Isogen": 264
    }
  },
  {
    "name": "Ytirium IV-Grade",
    "baseName": "Ytirium",
    "typeId": 74528,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.6,
    "yieldsPerBatch": {
      "Isogen": 276
    }
  },
  {
    "name": "Compressed Ytirium IV-Grade",
    "baseName": "Ytirium",
    "typeId": 75282,
    "category": "a0_abyssal",
    "skillGroup": "coherent",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.006,
    "yieldsPerBatch": {
      "Isogen": 276
    }
  },
  {
    "name": "Bitumens",
    "baseName": "Bitumens",
    "typeId": 45492,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 6000,
      "Mexallon": 400,
      "Hydrocarbons": 65
    }
  },
  {
    "name": "Compressed Bitumens",
    "baseName": "Bitumens",
    "typeId": 62454,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 6000,
      "Mexallon": 400,
      "Hydrocarbons": 65
    }
  },
  {
    "name": "Brimful Bitumens",
    "baseName": "Bitumens",
    "typeId": 46284,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 6900,
      "Mexallon": 460,
      "Hydrocarbons": 75
    }
  },
  {
    "name": "Compressed Brimful Bitumens",
    "baseName": "Bitumens",
    "typeId": 62455,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 6900,
      "Mexallon": 460,
      "Hydrocarbons": 75
    }
  },
  {
    "name": "Glistening Bitumens",
    "baseName": "Bitumens",
    "typeId": 46285,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 12000,
      "Mexallon": 800,
      "Hydrocarbons": 130
    }
  },
  {
    "name": "Compressed Glistening Bitumens",
    "baseName": "Bitumens",
    "typeId": 62456,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 12000,
      "Mexallon": 800,
      "Hydrocarbons": 130
    }
  },
  {
    "name": "Carnotite",
    "baseName": "Carnotite",
    "typeId": 45502,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 15,
      "Cobalt": 10,
      "Technetium": 50
    }
  },
  {
    "name": "Compressed Carnotite",
    "baseName": "Carnotite",
    "typeId": 62492,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 15,
      "Cobalt": 10,
      "Technetium": 50
    }
  },
  {
    "name": "Replete Carnotite",
    "baseName": "Carnotite",
    "typeId": 46304,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 17,
      "Cobalt": 12,
      "Technetium": 58
    }
  },
  {
    "name": "Compressed Replete Carnotite",
    "baseName": "Carnotite",
    "typeId": 62493,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 17,
      "Cobalt": 12,
      "Technetium": 58
    }
  },
  {
    "name": "Glowing Carnotite",
    "baseName": "Carnotite",
    "typeId": 46305,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 30,
      "Cobalt": 20,
      "Technetium": 100
    }
  },
  {
    "name": "Compressed Glowing Carnotite",
    "baseName": "Carnotite",
    "typeId": 62494,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 30,
      "Cobalt": 20,
      "Technetium": 100
    }
  },
  {
    "name": "Chromite",
    "baseName": "Chromite",
    "typeId": 45501,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 10,
      "Chromium": 40
    }
  },
  {
    "name": "Compressed Chromite",
    "baseName": "Chromite",
    "typeId": 62480,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 10,
      "Chromium": 40
    }
  },
  {
    "name": "Lavish Chromite",
    "baseName": "Chromite",
    "typeId": 46302,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 12,
      "Chromium": 46
    }
  },
  {
    "name": "Compressed Lavish Chromite",
    "baseName": "Chromite",
    "typeId": 62481,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 12,
      "Chromium": 46
    }
  },
  {
    "name": "Shimmering Chromite",
    "baseName": "Chromite",
    "typeId": 46303,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 20,
      "Chromium": 80
    }
  },
  {
    "name": "Compressed Shimmering Chromite",
    "baseName": "Chromite",
    "typeId": 62482,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 20,
      "Chromium": 80
    }
  },
  {
    "name": "Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 45506,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 15,
      "Tungsten": 10,
      "Mercury": 50
    }
  },
  {
    "name": "Compressed Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 62495,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 15,
      "Tungsten": 10,
      "Mercury": 50
    }
  },
  {
    "name": "Replete Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 46310,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 17,
      "Tungsten": 12,
      "Mercury": 58
    }
  },
  {
    "name": "Compressed Replete Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 62496,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 17,
      "Tungsten": 12,
      "Mercury": 58
    }
  },
  {
    "name": "Glowing Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 46311,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 30,
      "Tungsten": 20,
      "Mercury": 100
    }
  },
  {
    "name": "Compressed Glowing Cinnabar",
    "baseName": "Cinnabar",
    "typeId": 62497,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 30,
      "Tungsten": 20,
      "Mercury": 100
    }
  },
  {
    "name": "Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 45494,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Cobalt": 40
    }
  },
  {
    "name": "Compressed Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 62474,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Cobalt": 40
    }
  },
  {
    "name": "Copious Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 46288,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Cobalt": 46
    }
  },
  {
    "name": "Compressed Copious Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 62475,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Cobalt": 46
    }
  },
  {
    "name": "Twinkling Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 46289,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Cobalt": 80
    }
  },
  {
    "name": "Compressed Twinkling Cobaltite",
    "baseName": "Cobaltite",
    "typeId": 62476,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Cobalt": 80
    }
  },
  {
    "name": "Coesite",
    "baseName": "Coesite",
    "typeId": 45493,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 2000,
      "Mexallon": 400,
      "Silicates": 65
    }
  },
  {
    "name": "Compressed Coesite",
    "baseName": "Coesite",
    "typeId": 62457,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 2000,
      "Mexallon": 400,
      "Silicates": 65
    }
  },
  {
    "name": "Brimful Coesite",
    "baseName": "Coesite",
    "typeId": 46286,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 2300,
      "Mexallon": 460,
      "Silicates": 75
    }
  },
  {
    "name": "Compressed Brimful Coesite",
    "baseName": "Coesite",
    "typeId": 62458,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 2300,
      "Mexallon": 460,
      "Silicates": 75
    }
  },
  {
    "name": "Glistening Coesite",
    "baseName": "Coesite",
    "typeId": 46287,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 4000,
      "Mexallon": 800,
      "Silicates": 130
    }
  },
  {
    "name": "Compressed Glistening Coesite",
    "baseName": "Coesite",
    "typeId": 62459,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 4000,
      "Mexallon": 800,
      "Silicates": 130
    }
  },
  {
    "name": "Euxenite",
    "baseName": "Euxenite",
    "typeId": 45495,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Scandium": 40
    }
  },
  {
    "name": "Compressed Euxenite",
    "baseName": "Euxenite",
    "typeId": 62471,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Scandium": 40
    }
  },
  {
    "name": "Copious Euxenite",
    "baseName": "Euxenite",
    "typeId": 46290,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Scandium": 46
    }
  },
  {
    "name": "Compressed Copious Euxenite",
    "baseName": "Euxenite",
    "typeId": 62472,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Scandium": 46
    }
  },
  {
    "name": "Twinkling Euxenite",
    "baseName": "Euxenite",
    "typeId": 46291,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Scandium": 80
    }
  },
  {
    "name": "Compressed Twinkling Euxenite",
    "baseName": "Euxenite",
    "typeId": 62473,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Scandium": 80
    }
  },
  {
    "name": "Loparite",
    "baseName": "Loparite",
    "typeId": 45512,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 20,
      "Scandium": 20,
      "Platinum": 10,
      "Promethium": 22
    }
  },
  {
    "name": "Compressed Loparite",
    "baseName": "Loparite",
    "typeId": 62504,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 20,
      "Scandium": 20,
      "Platinum": 10,
      "Promethium": 22
    }
  },
  {
    "name": "Bountiful Loparite",
    "baseName": "Loparite",
    "typeId": 46316,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 23,
      "Scandium": 23,
      "Platinum": 12,
      "Promethium": 25
    }
  },
  {
    "name": "Compressed Bountiful Loparite",
    "baseName": "Loparite",
    "typeId": 62505,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 23,
      "Scandium": 23,
      "Platinum": 12,
      "Promethium": 25
    }
  },
  {
    "name": "Shining Loparite",
    "baseName": "Loparite",
    "typeId": 46317,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 40,
      "Scandium": 40,
      "Platinum": 20,
      "Promethium": 44
    }
  },
  {
    "name": "Compressed Shining Loparite",
    "baseName": "Loparite",
    "typeId": 62506,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 40,
      "Scandium": 40,
      "Platinum": 20,
      "Promethium": 44
    }
  },
  {
    "name": "Monazite",
    "baseName": "Monazite",
    "typeId": 45511,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 20,
      "Tungsten": 20,
      "Chromium": 10,
      "Neodymium": 22
    }
  },
  {
    "name": "Compressed Monazite",
    "baseName": "Monazite",
    "typeId": 62507,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 20,
      "Tungsten": 20,
      "Chromium": 10,
      "Neodymium": 22
    }
  },
  {
    "name": "Bountiful Monazite",
    "baseName": "Monazite",
    "typeId": 46314,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 23,
      "Tungsten": 23,
      "Chromium": 12,
      "Neodymium": 25
    }
  },
  {
    "name": "Compressed Bountiful Monazite",
    "baseName": "Monazite",
    "typeId": 62508,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 23,
      "Tungsten": 23,
      "Chromium": 12,
      "Neodymium": 25
    }
  },
  {
    "name": "Shining Monazite",
    "baseName": "Monazite",
    "typeId": 46315,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 40,
      "Tungsten": 40,
      "Chromium": 20,
      "Neodymium": 44
    }
  },
  {
    "name": "Compressed Shining Monazite",
    "baseName": "Monazite",
    "typeId": 62509,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 40,
      "Tungsten": 40,
      "Chromium": 20,
      "Neodymium": 44
    }
  },
  {
    "name": "Otavite",
    "baseName": "Otavite",
    "typeId": 45498,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 10,
      "Cadmium": 40
    }
  },
  {
    "name": "Compressed Otavite",
    "baseName": "Otavite",
    "typeId": 62483,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 10,
      "Cadmium": 40
    }
  },
  {
    "name": "Lavish Otavite",
    "baseName": "Otavite",
    "typeId": 46296,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 12,
      "Cadmium": 46
    }
  },
  {
    "name": "Compressed Lavish Otavite",
    "baseName": "Otavite",
    "typeId": 62484,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 12,
      "Cadmium": 46
    }
  },
  {
    "name": "Shimmering Otavite",
    "baseName": "Otavite",
    "typeId": 46297,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 20,
      "Cadmium": 80
    }
  },
  {
    "name": "Compressed Shimmering Otavite",
    "baseName": "Otavite",
    "typeId": 62485,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 20,
      "Cadmium": 80
    }
  },
  {
    "name": "Pollucite",
    "baseName": "Pollucite",
    "typeId": 45504,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 15,
      "Scandium": 10,
      "Caesium": 50
    }
  },
  {
    "name": "Compressed Pollucite",
    "baseName": "Pollucite",
    "typeId": 62498,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 15,
      "Scandium": 10,
      "Caesium": 50
    }
  },
  {
    "name": "Replete Pollucite",
    "baseName": "Pollucite",
    "typeId": 46308,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 17,
      "Scandium": 12,
      "Caesium": 58
    }
  },
  {
    "name": "Compressed Replete Pollucite",
    "baseName": "Pollucite",
    "typeId": 62499,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 17,
      "Scandium": 12,
      "Caesium": 58
    }
  },
  {
    "name": "Glowing Pollucite",
    "baseName": "Pollucite",
    "typeId": 46309,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Hydrocarbons": 30,
      "Scandium": 20,
      "Caesium": 100
    }
  },
  {
    "name": "Compressed Glowing Pollucite",
    "baseName": "Pollucite",
    "typeId": 62500,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Hydrocarbons": 30,
      "Scandium": 20,
      "Caesium": 100
    }
  },
  {
    "name": "Scheelite",
    "baseName": "Scheelite",
    "typeId": 45497,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Tungsten": 40
    }
  },
  {
    "name": "Compressed Scheelite",
    "baseName": "Scheelite",
    "typeId": 62468,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tungsten": 40
    }
  },
  {
    "name": "Copious Scheelite",
    "baseName": "Scheelite",
    "typeId": 46294,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Tungsten": 46
    }
  },
  {
    "name": "Compressed Copious Scheelite",
    "baseName": "Scheelite",
    "typeId": 62469,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tungsten": 46
    }
  },
  {
    "name": "Twinkling Scheelite",
    "baseName": "Scheelite",
    "typeId": 46295,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Tungsten": 80
    }
  },
  {
    "name": "Compressed Twinkling Scheelite",
    "baseName": "Scheelite",
    "typeId": 62470,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Tungsten": 80
    }
  },
  {
    "name": "Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 45499,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 10,
      "Platinum": 40
    }
  },
  {
    "name": "Compressed Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 62486,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 10,
      "Platinum": 40
    }
  },
  {
    "name": "Lavish Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 46298,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 12,
      "Platinum": 46
    }
  },
  {
    "name": "Compressed Lavish Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 62487,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 12,
      "Platinum": 46
    }
  },
  {
    "name": "Shimmering Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 46299,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Evaporite Deposits": 20,
      "Platinum": 80
    }
  },
  {
    "name": "Compressed Shimmering Sperrylite",
    "baseName": "Sperrylite",
    "typeId": 62488,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Evaporite Deposits": 20,
      "Platinum": 80
    }
  },
  {
    "name": "Sylvite",
    "baseName": "Sylvite",
    "typeId": 45491,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 4000,
      "Mexallon": 400,
      "Evaporite Deposits": 65
    }
  },
  {
    "name": "Compressed Sylvite",
    "baseName": "Sylvite",
    "typeId": 62460,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 4000,
      "Mexallon": 400,
      "Evaporite Deposits": 65
    }
  },
  {
    "name": "Brimful Sylvite",
    "baseName": "Sylvite",
    "typeId": 46282,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 4600,
      "Mexallon": 460,
      "Evaporite Deposits": 75
    }
  },
  {
    "name": "Compressed Brimful Sylvite",
    "baseName": "Sylvite",
    "typeId": 62461,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 4600,
      "Mexallon": 460,
      "Evaporite Deposits": 75
    }
  },
  {
    "name": "Glistening Sylvite",
    "baseName": "Sylvite",
    "typeId": 46283,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 8000,
      "Mexallon": 800,
      "Evaporite Deposits": 130
    }
  },
  {
    "name": "Compressed Glistening Sylvite",
    "baseName": "Sylvite",
    "typeId": 62466,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 8000,
      "Mexallon": 800,
      "Evaporite Deposits": 130
    }
  },
  {
    "name": "Titanite",
    "baseName": "Titanite",
    "typeId": 45496,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Titanium": 40
    }
  },
  {
    "name": "Compressed Titanite",
    "baseName": "Titanite",
    "typeId": 62477,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Titanium": 40
    }
  },
  {
    "name": "Copious Titanite",
    "baseName": "Titanite",
    "typeId": 46292,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Titanium": 46
    }
  },
  {
    "name": "Compressed Copious Titanite",
    "baseName": "Titanite",
    "typeId": 62478,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Titanium": 46
    }
  },
  {
    "name": "Twinkling Titanite",
    "baseName": "Titanite",
    "typeId": 46293,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Titanium": 80
    }
  },
  {
    "name": "Compressed Twinkling Titanite",
    "baseName": "Titanite",
    "typeId": 62479,
    "category": "moon",
    "skillGroup": "moon_r8",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Titanium": 80
    }
  },
  {
    "name": "Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 45500,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 10,
      "Vanadium": 40
    }
  },
  {
    "name": "Compressed Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 62489,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 10,
      "Vanadium": 40
    }
  },
  {
    "name": "Lavish Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 46300,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 12,
      "Vanadium": 46
    }
  },
  {
    "name": "Compressed Lavish Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 62490,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 12,
      "Vanadium": 46
    }
  },
  {
    "name": "Shimmering Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 46301,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 20,
      "Vanadium": 80
    }
  },
  {
    "name": "Compressed Shimmering Vanadinite",
    "baseName": "Vanadinite",
    "typeId": 62491,
    "category": "moon",
    "skillGroup": "moon_r16",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 20,
      "Vanadium": 80
    }
  },
  {
    "name": "Xenotime",
    "baseName": "Xenotime",
    "typeId": 45510,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 20,
      "Cobalt": 20,
      "Vanadium": 10,
      "Dysprosium": 22
    }
  },
  {
    "name": "Compressed Xenotime",
    "baseName": "Xenotime",
    "typeId": 62510,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 20,
      "Cobalt": 20,
      "Vanadium": 10,
      "Dysprosium": 22
    }
  },
  {
    "name": "Bountiful Xenotime",
    "baseName": "Xenotime",
    "typeId": 46312,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 23,
      "Cobalt": 23,
      "Vanadium": 12,
      "Dysprosium": 25
    }
  },
  {
    "name": "Compressed Bountiful Xenotime",
    "baseName": "Xenotime",
    "typeId": 62511,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 23,
      "Cobalt": 23,
      "Vanadium": 12,
      "Dysprosium": 25
    }
  },
  {
    "name": "Shining Xenotime",
    "baseName": "Xenotime",
    "typeId": 46313,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Atmospheric Gases": 40,
      "Cobalt": 40,
      "Vanadium": 20,
      "Dysprosium": 44
    }
  },
  {
    "name": "Compressed Shining Xenotime",
    "baseName": "Xenotime",
    "typeId": 62512,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Atmospheric Gases": 40,
      "Cobalt": 40,
      "Vanadium": 20,
      "Dysprosium": 44
    }
  },
  {
    "name": "Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 45513,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 20,
      "Titanium": 20,
      "Cadmium": 10,
      "Thulium": 22
    }
  },
  {
    "name": "Compressed Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 62513,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 20,
      "Titanium": 20,
      "Cadmium": 10,
      "Thulium": 22
    }
  },
  {
    "name": "Bountiful Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 46318,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 23,
      "Titanium": 23,
      "Cadmium": 12,
      "Thulium": 25
    }
  },
  {
    "name": "Compressed Bountiful Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 62514,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 23,
      "Titanium": 23,
      "Cadmium": 12,
      "Thulium": 25
    }
  },
  {
    "name": "Shining Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 46319,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 40,
      "Titanium": 40,
      "Cadmium": 20,
      "Thulium": 44
    }
  },
  {
    "name": "Compressed Shining Ytterbite",
    "baseName": "Ytterbite",
    "typeId": 62515,
    "category": "moon",
    "skillGroup": "moon_r64",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 40,
      "Titanium": 40,
      "Cadmium": 20,
      "Thulium": 44
    }
  },
  {
    "name": "Zeolites",
    "baseName": "Zeolites",
    "typeId": 45490,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 8000,
      "Mexallon": 400,
      "Atmospheric Gases": 65
    }
  },
  {
    "name": "Compressed Zeolites",
    "baseName": "Zeolites",
    "typeId": 62463,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 8000,
      "Mexallon": 400,
      "Atmospheric Gases": 65
    }
  },
  {
    "name": "Brimful Zeolites",
    "baseName": "Zeolites",
    "typeId": 46280,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 9200,
      "Mexallon": 460,
      "Atmospheric Gases": 75
    }
  },
  {
    "name": "Compressed Brimful Zeolites",
    "baseName": "Zeolites",
    "typeId": 62464,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 9200,
      "Mexallon": 460,
      "Atmospheric Gases": 75
    }
  },
  {
    "name": "Glistening Zeolites",
    "baseName": "Zeolites",
    "typeId": 46281,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Pyerite": 16000,
      "Mexallon": 800,
      "Atmospheric Gases": 130
    }
  },
  {
    "name": "Compressed Glistening Zeolites",
    "baseName": "Zeolites",
    "typeId": 62467,
    "category": "moon",
    "skillGroup": "moon_r4",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Pyerite": 16000,
      "Mexallon": 800,
      "Atmospheric Gases": 130
    }
  },
  {
    "name": "Zircon",
    "baseName": "Zircon",
    "typeId": 45503,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 15,
      "Titanium": 10,
      "Hafnium": 50
    }
  },
  {
    "name": "Compressed Zircon",
    "baseName": "Zircon",
    "typeId": 62501,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 15,
      "Titanium": 10,
      "Hafnium": 50
    }
  },
  {
    "name": "Replete Zircon",
    "baseName": "Zircon",
    "typeId": 46306,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 17,
      "Titanium": 12,
      "Hafnium": 58
    }
  },
  {
    "name": "Compressed Replete Zircon",
    "baseName": "Zircon",
    "typeId": 62502,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 17,
      "Titanium": 12,
      "Hafnium": 58
    }
  },
  {
    "name": "Glowing Zircon",
    "baseName": "Zircon",
    "typeId": 46307,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": false,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 10,
    "yieldsPerBatch": {
      "Silicates": 30,
      "Titanium": 20,
      "Hafnium": 100
    }
  },
  {
    "name": "Compressed Glowing Zircon",
    "baseName": "Zircon",
    "typeId": 62503,
    "category": "moon",
    "skillGroup": "moon_r32",
    "isCompressed": true,
    "bonusPct": 100,
    "batchSize": 100,
    "unitVolume": 0.1,
    "yieldsPerBatch": {
      "Silicates": 30,
      "Titanium": 20,
      "Hafnium": 100
    }
  },
  {
    "name": "Blue Ice",
    "baseName": "Blue Ice",
    "typeId": 16264,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Oxygen Isotopes": 414
    }
  },
  {
    "name": "Compressed Blue Ice",
    "baseName": "Blue Ice",
    "typeId": 28433,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Oxygen Isotopes": 414
    }
  },
  {
    "name": "Blue Ice IV-Grade",
    "baseName": "Blue Ice",
    "typeId": 17975,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Oxygen Isotopes": 483
    }
  },
  {
    "name": "Compressed Blue Ice IV-Grade",
    "baseName": "Blue Ice",
    "typeId": 28443,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Oxygen Isotopes": 483
    }
  },
  {
    "name": "Clear Icicle",
    "baseName": "Clear Icicle",
    "typeId": 16262,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Helium Isotopes": 414,
      "Strontium Clathrates": 1
    }
  },
  {
    "name": "Compressed Clear Icicle",
    "baseName": "Clear Icicle",
    "typeId": 28434,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Helium Isotopes": 414,
      "Strontium Clathrates": 1
    }
  },
  {
    "name": "Clear Icicle IV-Grade",
    "baseName": "Clear Icicle",
    "typeId": 17978,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Helium Isotopes": 483,
      "Strontium Clathrates": 1
    }
  },
  {
    "name": "Compressed Clear Icicle IV-Grade",
    "baseName": "Clear Icicle",
    "typeId": 28436,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Helium Isotopes": 483,
      "Strontium Clathrates": 1
    }
  },
  {
    "name": "Dark Glitter",
    "baseName": "Dark Glitter",
    "typeId": 16267,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 691,
      "Liquid Ozone": 1381,
      "Strontium Clathrates": 69
    }
  },
  {
    "name": "Compressed Dark Glitter",
    "baseName": "Dark Glitter",
    "typeId": 28435,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 691,
      "Liquid Ozone": 1381,
      "Strontium Clathrates": 69
    }
  },
  {
    "name": "Gelidus",
    "baseName": "Gelidus",
    "typeId": 16268,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 345,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 104
    }
  },
  {
    "name": "Compressed Gelidus",
    "baseName": "Gelidus",
    "typeId": 28437,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 345,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 104
    }
  },
  {
    "name": "Glacial Mass",
    "baseName": "Glacial Mass",
    "typeId": 16263,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Hydrogen Isotopes": 414
    }
  },
  {
    "name": "Compressed Glacial Mass",
    "baseName": "Glacial Mass",
    "typeId": 28438,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Hydrogen Isotopes": 414
    }
  },
  {
    "name": "Glacial Mass IV-Grade",
    "baseName": "Glacial Mass",
    "typeId": 17977,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Hydrogen Isotopes": 483
    }
  },
  {
    "name": "Compressed Glacial Mass IV-Grade",
    "baseName": "Glacial Mass",
    "typeId": 28442,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Hydrogen Isotopes": 483
    }
  },
  {
    "name": "Glare Crust",
    "baseName": "Glare Crust",
    "typeId": 16266,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 1381,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 35
    }
  },
  {
    "name": "Compressed Glare Crust",
    "baseName": "Glare Crust",
    "typeId": 28439,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 1381,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 35
    }
  },
  {
    "name": "Krystallos",
    "baseName": "Krystallos",
    "typeId": 16269,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 173,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 173
    }
  },
  {
    "name": "Compressed Krystallos",
    "baseName": "Krystallos",
    "typeId": 28440,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 173,
      "Liquid Ozone": 691,
      "Strontium Clathrates": 173
    }
  },
  {
    "name": "White Glaze",
    "baseName": "White Glaze",
    "typeId": 16265,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Nitrogen Isotopes": 414
    }
  },
  {
    "name": "Compressed White Glaze",
    "baseName": "White Glaze",
    "typeId": 28444,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 0,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 69,
      "Liquid Ozone": 35,
      "Strontium Clathrates": 1,
      "Nitrogen Isotopes": 414
    }
  },
  {
    "name": "White Glaze IV-Grade",
    "baseName": "White Glaze",
    "typeId": 17976,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": false,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 1000,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Nitrogen Isotopes": 483
    }
  },
  {
    "name": "Compressed White Glaze IV-Grade",
    "baseName": "White Glaze",
    "typeId": 28441,
    "category": "ice",
    "skillGroup": "ice",
    "isCompressed": true,
    "bonusPct": 15,
    "batchSize": 1,
    "unitVolume": 100,
    "yieldsPerBatch": {
      "Heavy Water": 104,
      "Liquid Ozone": 55,
      "Strontium Clathrates": 1,
      "Nitrogen Isotopes": 483
    }
  }
];
