/* iamcal/enchant-order, MIT. See LICENSE.txt. */
var data = {
    enchants: {
        protection: {
            levelMax: "4",
            weight: "1",
            incompatible: ["blast_protection", "fire_protection", "projectile_protection"],
            items: ["helmet", "chestplate", "leggings", "boots", "turtle_shell"]
        },
        aqua_affinity: {
            levelMax: "1",
            weight: "2",
            incompatible: [],
            items: ["helmet", "turtle_shell"]
        },
        bane_of_arthropods: {
            levelMax: "5",
            weight: "1",
            incompatible: ["smite", "sharpness", "density", "breach"],
            items: ["sword", "axe", "mace", "spear"]
        },
        blast_protection: {
            levelMax: "4",
            weight: "2",
            incompatible: ["fire_protection", "protection", "projectile_protection"],
            items: ["helmet", "chestplate", "leggings", "boots", "turtle_shell"]
        },
        channeling: {
            levelMax: "1",
            weight: "4",
            incompatible: ["riptide"],
            items: ["trident"]
        },
        depth_strider: {
            levelMax: "3",
            weight: "2",
            incompatible: ["frost_walker"],
            items: ["boots"]
        },
        efficiency: {
            levelMax: "5",
            weight: "1",
            incompatible: [],
            items: ["pickaxe", "shovel", "axe", "hoe", "shears"]
        },
        feather_falling: {
            levelMax: "4",
            weight: "1",
            incompatible: [],
            items: ["boots"]
        },
        fire_aspect: {
            levelMax: "2",
            weight: "2",
            incompatible: [],
            items: ["sword", "mace", "spear"]
        },
        fire_protection: {
            levelMax: "4",
            weight: "1",
            incompatible: ["blast_protection", "protection", "projectile_protection"],
            items: ["helmet", "chestplate", "leggings", "boots", "turtle_shell"]
        },
        flame: {
            levelMax: "1",
            weight: "2",
            incompatible: [],
            items: ["bow"]
        },
        fortune: {
            levelMax: "3",
            weight: "2",
            incompatible: ["silk_touch"],
            items: ["pickaxe", "shovel", "axe", "hoe"]
        },
        frost_walker: {
            levelMax: "2",
            weight: "2",
            incompatible: ["depth_strider"],
            items: ["boots"]
        },
        impaling: {
            levelMax: "5",
            weight: "2",
            incompatible: [],
            items: ["trident"]
        },
        infinity: {
            levelMax: "1",
            weight: "4",
            incompatible: ["mending"],
            items: ["bow"]
        },
        knockback: {
            levelMax: "2",
            weight: "1",
            incompatible: [],
            items: ["sword", "spear"]
        },
        looting: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["sword", "spear"]
        },
        loyalty: {
            levelMax: "3",
            weight: "1",
            incompatible: ["riptide"],
            items: ["trident"]
        },
        luck_of_the_sea: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["fishing_rod"]
        },
        lunge: {
            levelMax: "3",
            weight: "1",
            incompatible: [],
            items: ["spear"]
        },
        lure: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["fishing_rod"]
        },
        mending: {
            levelMax: "1",
            weight: "2",
            incompatible: ["infinity"],
            items: ["helmet", "chestplate", "leggings", "boots", "pickaxe", "shovel", "axe", "sword", "hoe", "brush", "fishing_rod",
                "bow", "shears", "flint_and_steel", "carrot_on_a_stick", "warped_fungus_on_a_stick", "shield", "elytra", "trident",
                "turtle_shell", "crossbow", "mace", "spear"
            ]
        },
        multishot: {
            levelMax: "1",
            weight: "2",
            incompatible: ["piercing"],
            items: ["crossbow"]
        },
        piercing: {
            levelMax: "4",
            weight: "1",
            incompatible: ["multishot"],
            items: ["crossbow"]
        },
        power: {
            levelMax: "5",
            weight: "1",
            incompatible: [],
            items: ["bow"]
        },
        projectile_protection: {
            levelMax: "4",
            weight: "1",
            incompatible: ["protection", "blast_protection", "fire_protection"],
            items: ["helmet", "chestplate", "leggings", "boots", "turtle_shell"]
        },
        punch: {
            levelMax: "2",
            weight: "2",
            incompatible: [],
            items: ["bow"]
        },
        quick_charge: {
            levelMax: "3",
            weight: "1",
            incompatible: [],
            items: ["crossbow"]
        },
        respiration: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["helmet", "turtle_shell"]
        },
        riptide: {
            levelMax: "3",
            weight: "2",
            incompatible: ["channeling", "loyalty"],
            items: ["trident"]
        },
        sharpness: {
            levelMax: "5",
            weight: "1",
            incompatible: ["bane_of_arthropods", "smite"],
            items: ["sword", "axe", "spear"]
        },
        silk_touch: {
            levelMax: "1",
            weight: "4",
            incompatible: ["fortune"],
            items: ["pickaxe", "shovel", "axe", "hoe"]
        },
        smite: {
            levelMax: "5",
            weight: "1",
            incompatible: ["bane_of_arthropods", "sharpness", "density", "breach"],
            items: ["sword", "axe", "mace", "spear"]
        },
        soul_speed: {
            levelMax: "3",
            weight: "4",
            incompatible: [],
            items: ["boots"]
        },
        sweeping: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["sword"]
        },
        swift_sneak: {
            levelMax: "3",
            weight: "4",
            incompatible: [],
            items: ["leggings"]
        },
        thorns: {
            levelMax: "3",
            weight: "4",
            incompatible: [],
            items: ["helmet", "chestplate", "leggings", "boots", "turtle_shell"]
        },
        unbreaking: {
            levelMax: "3",
            weight: "1",
            incompatible: [],
            items: ["helmet", "chestplate", "leggings", "boots", "pickaxe", "shovel", "axe", "sword", "hoe", "brush", "fishing_rod",
                "bow", "shears", "flint_and_steel", "carrot_on_a_stick", "warped_fungus_on_a_stick", "shield", "elytra", "trident",
                "turtle_shell", "crossbow", "mace", "spear"
            ]
        },
        binding_curse: {
            levelMax: "1",
            weight: "4",
            incompatible: [],
            items: ["helmet", "chestplate", "leggings", "boots", "elytra", "pumpkin", "helmet", "turtle_shell"]
        },
        vanishing_curse: {
            levelMax: "1",
            weight: "4",
            incompatible: [],
            items: ["helmet", "chestplate", "leggings", "boots", "pickaxe", "shovel", "axe", "sword", "hoe", "brush", "fishing_rod",
                "bow", "shears", "flint_and_steel", "carrot_on_a_stick", "warped_fungus_on_a_stick", "shield", "elytra", "pumpkin",
                "helmet", "trident", "turtle_shell", "crossbow", "mace", "spear"
            ]
        },
        density: {
            levelMax: "5",
            weight: "1",
            incompatible: ["breach", "smite", "bane_of_arthropods"],
            items: ["mace"]
        },
        breach: {
            levelMax: "4",
            weight: "2",
            incompatible: ["density", "smite", "bane_of_arthropods"],
            items: ["mace"]
        },
        wind_burst: {
            levelMax: "3",
            weight: "2",
            incompatible: [],
            items: ["mace"]
        }
    },
    items: [
        'helmet',
        'chestplate',
        'leggings',
        'boots',
        'turtle_shell',
        'elytra',

        'sword',
        'axe',
        'mace',
        'spear',

        'trident',
        'bow',
        'crossbow',

        'pickaxe',
        'shovel',
        'hoe',
        'shield',
        'brush',

        'fishing_rod',
        'shears',
        'flint_and_steel',
        'carrot_on_a_stick',
        'warped_fungus_on_a_stick',
        'pumpkin',
        'book',
    ]
};


const names={
  "helmet": "头盔",
  "chestplate": "胸甲",
  "leggings": "护腿",
  "boots": "靴子",
  "turtle_shell": "海龟壳",
  "elytra": "鞘翅",
  "sword": "剑",
  "axe": "斧头",
  "mace": "重锤",
  "trident": "三叉戟",
  "pickaxe": "镐",
  "shovel": "铲",
  "hoe": "锄头",
  "bow": "弓",
  "shield": "盾牌",
  "crossbow": "弩",
  "brush": "刷子",
  "spear": "矛",
  "fishing_rod": "钓鱼竿",
  "shears": "剪刀",
  "flint_and_steel": "打火石",
  "carrot_on_a_stick": "胡萝卜钓竿",
  "warped_fungus_on_a_stick": "诡异菌钓竿",
  "pumpkin": "南瓜",
  "book": "书",
  "protection": "保护",
  "aqua_affinity": "水下速掘",
  "bane_of_arthropods": "节肢杀手",
  "blast_protection": "爆炸保护",
  "channeling": "引雷",
  "depth_strider": "深海探索者",
  "efficiency": "效率",
  "feather_falling": "掉落缓冲",
  "fire_aspect": "火焰附加",
  "fire_protection": "火焰保护",
  "flame": "火矢",
  "fortune": "时运",
  "frost_walker": "冰霜行者",
  "impaling": "穿刺",
  "infinity": "无限",
  "knockback": "击退",
  "looting": "掠夺",
  "loyalty": "忠诚",
  "luck_of_the_sea": "海之眷顾",
  "lunge": "突进",
  "lure": "钓饵",
  "mending": "经验修补",
  "multishot": "多重射击",
  "piercing": "穿透",
  "power": "力量",
  "projectile_protection": "弹射物保护",
  "punch": "冲击",
  "quick_charge": "快速装填",
  "respiration": "水下呼吸",
  "riptide": "激流",
  "sharpness": "锋利",
  "silk_touch": "精准采集",
  "smite": "亡灵杀手",
  "soul_speed": "灵魂疾行",
  "sweeping": "横扫之刃",
  "swift_sneak": "迅捷潜行",
  "thorns": "荆棘",
  "unbreaking": "耐久",
  "binding_curse": "绑定诅咒",
  "vanishing_curse": "消失诅咒",
  "density": "致密",
  "breach": "破甲",
  "wind_burst": "风爆"
};
function validateEnchantSelection(item,selection){
 if(!data.items.includes(item)||item==='book')throw Error('请选择有效装备。');
 const entries=Object.entries(selection).filter(([,level])=>level!==0);
 if(!entries.length||entries.length>10)throw Error('请选择 1 至 10 种附魔。');
 for(const [id,level] of entries){const e=data.enchants[id];if(!e||!e.items.includes(item)||!Number.isInteger(level)||level<1||level>Number(e.levelMax))throw Error('附魔或等级不适用于此装备。');if(e.incompatible.some(key=>entries.some(([id])=>id===key)))throw Error('所选附魔互不兼容，请调整组合。');}
 return entries;
}

const self={};let latest;function postMessage(msg){latest=msg;}
let ID_LIST = {};
let ENCHANTMENT2WEIGHT = [];
const MAXIMUM_MERGE_LEVELS = 39;
let ITEM_NAME;
let results = {};


self.onmessage = event => {
    if (event.data.msg === 'set_data') {
        const { enchants } = event.data.data;

        let id = 0;
        for (let enchant in enchants) {
            const enchant_data = enchants[enchant];

            const weight = enchant_data['weight'];

            ID_LIST[enchant] = id;
            ENCHANTMENT2WEIGHT[id] = weight;
            id++;
        }
        Object.freeze(ENCHANTMENT2WEIGHT);
        Object.freeze(ID_LIST);
    }
    if (event.data.msg === 'process') {
        process(event.data.item, event.data.enchants, event.data.mode);
    }
};


function process(item, enchants, mode = 'levels') {
    ITEM_NAME = item
    Object.freeze(ITEM_NAME);

    let enchant_objs = []
    enchants.forEach(enchant => { // Creates objects of enchants
        let id = ID_LIST[enchant[0]]
        let e_obj = new item_obj('book', enchant[1] * ENCHANTMENT2WEIGHT[id], [id])
        e_obj.c = {I: id, l: e_obj.l, w: e_obj.w}
        enchant_objs.push(e_obj)
    });
    // Finds the most expensive enchant
    let mostExpensive = enchant_objs.reduce((maxIndex, item, currentIndex, array) => {
        return item.l > array[maxIndex].l ? currentIndex : maxIndex;
    }, 0);

    let id;
    if (ITEM_NAME === 'book') {
        id = enchant_objs[mostExpensive].e[0]
        item = new item_obj(id, enchant_objs[mostExpensive].l) // Makes the most expensive book the base
        item.e.push(id)
        enchant_objs.splice(mostExpensive, 1)
        // Finds a new most expensive enchant
        mostExpensive = enchant_objs.reduce((maxIndex, item, currentIndex, array) => {
            return item.l > array[maxIndex].l ? currentIndex : maxIndex;
        }, 0);
    } else {
        item = new item_obj('item')
    }
    let merged_item = new MergeEnchants(item, enchant_objs[mostExpensive]) // Merges the most expensive enchant with the item
    merged_item.c.L = {I: item.i, l: 0, w: 0}
    enchant_objs.splice(mostExpensive, 1)

    let all_objs = enchant_objs.concat(merged_item)
    let cheapest_items = cheapestItemsFromList(all_objs);

    let cheapest_cost = Infinity;
    let cheapest_key;
    for (const key in cheapest_items) {
        const item = cheapest_items[key];
        let item_cost;

        if (mode === 'levels') {
            item_cost = item.x;
        } else {
            item_cost = item.w;
        }
        if (item_cost < cheapest_cost) {
            cheapest_cost = item_cost;
            cheapest_key = key;
        }
    }
    const cheapest_item = cheapest_items[cheapest_key]

    let instructions = getInstructions(cheapest_item.c);

    let max_levels = 0
    instructions.forEach(key => {
        max_levels += key[2]
    });
    let max_xp = experience(max_levels)

    postMessage({
        msg: 'complete',
        item_obj: cheapest_item,
        instructions: instructions,
        extra: [max_levels, max_xp],
        enchants: enchants
    });

    results = {}
}


function getInstructions(comb) {
    let instructions = [];
    let child_instructions;
    for (const key in comb) {
        if (key === 'L' || key === 'R') {
            if (typeof (comb[key].I) === 'undefined') {
                child_instructions = getInstructions(comb[key])
                child_instructions.forEach(single_instruction => {
                    instructions.push(single_instruction);
                })
            }
            let id;
            if (Number.isInteger(comb[key].I)) {
                id = comb[key].I
                comb[key].I = Object.keys(ID_LIST).find(key => ID_LIST[key] === id);
            } else if (typeof (comb[key].I) === 'string' && !Object.keys(ID_LIST).includes(comb[key].I)) {
                comb[key].I = ITEM_NAME
            }
        }
    }
    let merge_cost;
    if (Number.isInteger(comb.R.v)) {
        merge_cost = comb.R.v + 2 ** comb.L.w - 1 + 2 ** comb.R.w - 1
    } else {
        merge_cost = comb.R.l + 2 ** comb.L.w - 1 + 2 ** comb.R.w - 1
    }
    let work = Math.max(comb.L.w, comb.R.w) + 1
    const single_instruction = [comb.L, comb.R, merge_cost, experience(merge_cost), 2 ** work - 1];
    instructions.push(single_instruction);
    return instructions;
}


function combinations(set, k) {
    let i, j, combs, head, tailcombs;

    // There is no way to take e.g. sets of 5 elements from
    // a set of 4.
    if (k > set.length || k <= 0) {
        return [];
    }

    // K-sized set has only one K-sized subset.
    if (k === set.length) {
        return [set];
    }

    // There is N 1-sized subsets in an N-sized set.
    if (k === 1) {
        combs = [];
        for (i = 0; i < set.length; i++) {
            combs.push([set[i]]);
        }
        return combs;
    }

    combs = [];
    for (i = 0; i < set.length - k + 1; i++) {
        // head is a list that includes only our current element.
        head = set.slice(i, i + 1);
        // We take smaller combinations from the subsequent elements
        tailcombs = combinations(set.slice(i + 1), k - 1);
        // For each (k-1)-combination we join it with the current
        // and store it to the set of k-combinations.
        for (j = 0; j < tailcombs.length; j++) {
            combs.push(head.concat(tailcombs[j]));
        }
    }
    return combs;
}


function hashFromItem(item_obj) {
    const enchants = item_obj.e;
    const sorted_ids = enchants.sort();
    const item_namespace = item_obj.i[0];
    const work = item_obj.w;
    return [item_namespace, sorted_ids, work];
}


function memoizeHashFromArguments(memoArgs) {
    let items = memoArgs[0];
    let hashes = new Array(items.length);

    items.forEach((item, index) => {
        hashes[index] = hashFromItem(item);
    });
    return hashes;
}


const memoizeCheapest = func => {

    return (...memoArgs) => {
        const args_key = memoizeHashFromArguments(memoArgs);
        if (!results[args_key]) {
            results[args_key] = func(...memoArgs);
        }
        return results[args_key];
    };
};


const cheapestItemsFromList = memoizeCheapest(items => {
    let work2item = {};
    const item_count = items.length;

    switch (item_count) {
        case 1: {
            const item = items[0];
            const work = item.w;
            work2item[work] = item;
            return work2item;
        }
        case 2: {
            const left_item = items[0],
                right_item = items[1];
            const cheapest_item = cheapestItemFromItems2(left_item, right_item);
            const cheapest_work = cheapest_item.w;
            work2item[cheapest_work] = cheapest_item;
            return work2item;
        }
        default: {
            return cheapestItemsFromListN(items, Math.floor(item_count / 2));
        }
    }
});


function cheapestItemFromItems2(left_item, right_item) {

    if (right_item.i === 'item') {
        return new MergeEnchants(right_item, left_item);
    } else if (left_item.i === 'item') {
        return new MergeEnchants(left_item, right_item);
    }

    let normal_item_obj;
    try {
        normal_item_obj = new MergeEnchants(left_item, right_item);
    } catch {
        return new MergeEnchants(right_item, left_item);
    }

    let reversed_item_obj;
    try {
        reversed_item_obj = new MergeEnchants(right_item, left_item);
    } catch {
        return normal_item_obj;
    }

    const cheapest_work2item = compareCheapest(normal_item_obj, reversed_item_obj);
    const prior_works = Object.keys(cheapest_work2item);
    const prior_work = prior_works[0];
    return cheapest_work2item[prior_work];
}


function cheapestItemsFromListN(items, max_subcount) {
    const cheapest_work2item = {};
    const cheapest_prior_works = [];

    for (let subcount = 1; subcount <= max_subcount; subcount++) {
        combinations(items, subcount).forEach(left_item => {
            const right_item = items.filter(item_obj => !left_item.includes(item_obj));

            const left_work2item = cheapestItemsFromList(left_item);
            const right_work2item = cheapestItemsFromList(right_item);
            const new_work2item = cheapestItemsFromDictionaries([left_work2item, right_work2item]);

            for (let work in new_work2item) {
                const new_item = new_work2item[work];
                const prior_work_exists = cheapest_prior_works.includes(work);

                if (prior_work_exists) {
                    const cheapest_item = cheapest_work2item[work];
                    const new_cheapest_work2item = compareCheapest(cheapest_item, new_item);
                    cheapest_work2item[work] = new_cheapest_work2item[work];
                } else {
                    cheapest_work2item[work] = new_item;
                    cheapest_prior_works.push(work);
                }
            }
        });
    }
    return cheapest_work2item;
}


function compareCheapest(item1, item2) {
    let work2item = {};

    const work1 = item1.w
    const work2 = item2.w

    if (work1 === work2) {
        const value1 = item1.l,
            value2 = item2.l;
        if (value1 === value2) {
            const min_xp_cost1 = item1.x,
                min_xp_cost2 = item2.x;
            if (min_xp_cost1 <= min_xp_cost2) {
                work2item[work1] = item1;
            } else {
                work2item[work2] = item2;
            }
        } else if (value1 < value2) {
            work2item[work1] = item1;
        } else {
            work2item[work2] = item2;
        }
    } else {
        work2item[work1] = item1;
        work2item[work2] = item2;
    }

    return work2item;
}


function cheapestItemsFromDictionaries(work2items) {
    const work2item_count = work2items.length;
    switch (work2item_count) {
        case 1:
            return work2items[0];
        case 2:
            const left_work2item = work2items[0],
                right_work2item = work2items[1];
            return cheapestItemsFromDictionaries2(left_work2item, right_work2item);
    }
}


function cheapestItemsFromDictionaries2(left_work2item, right_work2item) {
    let cheapest_work2item = {};
    const cheapest_prior_works = [];

    for (let left_work in left_work2item) {
        const left_item = left_work2item[left_work];

        for (let right_work in right_work2item) {
            const right_item = right_work2item[right_work];

            let new_work2item;
            try {
                new_work2item = cheapestItemsFromList([left_item, right_item]);
            } catch (error) {
                const merge_levels_too_expensive = error instanceof MergeLevelsTooExpensiveError;
                if (!merge_levels_too_expensive) {
                    throw error;
                }
            }

            for (let work in new_work2item) {
                const new_item = new_work2item[work];
                const prior_work_exists = cheapest_prior_works.includes(work);

                if (prior_work_exists) {
                    const cheapest_item = cheapest_work2item[work];
                    const new_cheapest_work2item = compareCheapest(cheapest_item, new_item);
                    cheapest_work2item[work] = new_cheapest_work2item[work];
                } else {
                    cheapest_work2item[work] = new_item;
                    cheapest_prior_works.push(work);
                }
            }
        }
    }
    cheapest_work2item = removeExpensiveCandidatesFromDictionary(cheapest_work2item);
    return cheapest_work2item;
}


class item_obj {
    constructor(name, value = 0, id = []) {
        this.i = name // item namespace: 'book' or 'item'
        this.e = id // enchant id
        this.c = {} // stores instructions
        this.w = 0 // work
        this.l = value // value, in MergeEnchants merge_cost
        this.x = 0 // total xp
    }
}


class MergeEnchants extends item_obj {
    // In MergeEnchants c.v: value and c.l: merge_cost (both for instructions), (this.l: value)
    constructor(left, right) {
        const merge_cost = right.l + 2 ** left.w - 1 + 2 ** right.w - 1
        if (merge_cost > MAXIMUM_MERGE_LEVELS) {
            throw new MergeLevelsTooExpensiveError();
        }
        let new_value = left.l + right.l
        super(left.i, new_value)
        this.e = left.e.concat(right.e) // list of enchants
        this.w = Math.max(left.w, right.w) + 1 // new work
        this.x = left.x + right.x + experience(merge_cost) // total xp
        this.c = {L: left.c, R: right.c, l: merge_cost, w: this.w, v: this.l} // instructions
    }
}

const experience = level => {
    if (level === 0) {
        return 0;
    } else if (level <= 16) {
        return level ** 2 + 6 * level
    } else if (level <= 31) {
        return 2.5 * level ** 2 - 40.5 * level + 360;
    } else {
        return 4.5 * level ** 2 - 162.5 * level + 2220;
    }
}


function removeExpensiveCandidatesFromDictionary(work2item) {
    const cheapest_work2item = {};
    let cheapest_value;

    for (let work in work2item) {
        const item = work2item[work];
        const value = item.l;

        if (!(value >= cheapest_value)) {
            cheapest_work2item[work] = item;
            cheapest_value = value;
        }
    }
    return cheapest_work2item;
}


class MergeLevelsTooExpensiveError extends Error {
    constructor(message = 'merge levels is above maximum allowed') {
        super(message);
        this.name = 'MergeLevelsTooExpensiveError';
    }
}

self.onmessage({data:{msg:'set_data',data}});
let item='sword',selection={},zh=false,answer='',page='items';
const tr=(en,cn)=>zh?cn:en;
const name=id=>zh?(names[id]||id):String(id).replaceAll('_',' ');
const btn=(action,text)=>({tag:'button',action,text});
function describe(n){return n.I!==undefined?name(n.I):'('+describe(n.L)+' + '+describe(n.R)+')';}
async function draw(){
 const children=[{tag:'h1',text:tr('Anvil order calculator','附魔顺序计算器')}];
 if(page==='items')for(const id of data.items.filter(x=>x!=='book'))children.push(btn('item:'+id,name(id)));
 else{
  children.push(btn('back',tr('Choose equipment','选择装备')), {tag:'h2',text:name(item)});
  for(const [id,e] of Object.entries(data.enchants).filter(([,e])=>e.items.includes(item)))children.push({tag:'label',children:[name(id)+' (0–'+e.levelMax+') ',{tag:'input',value:String(selection[id]||0),action:'level:'+id}]});
  children.push(btn('run',tr('Calculate','计算')),{tag:'pre',text:answer});
 }
 await amber.render({tag:'main',children});
}
amber.commands.register('calculate',async cmd=>{zh=cmd.locale==='zh-CN';await draw();});
amber.on('action',async e=>{
 if(e.id.startsWith('level:')){selection[e.id.slice(6)]=Number(e.value);return;}
 if(e.id.startsWith('item:')){item=e.id.slice(5);selection={};answer='';page='levels';}
 if(e.id==='back')page='items';
 if(e.id==='run')try{
  const enchants=validateEnchantSelection(item,selection);
  self.onmessage({data:{msg:'process',item,enchants,mode:'levels'}});
  answer=tr('Total levels','总等级费用')+' '+latest.extra[0]+' · '+latest.item_obj.x+' XP\n'+latest.instructions.map(([left,right,cost,xp,penalty])=>describe(left)+' + '+describe(right)+' → '+cost+' Lv · '+xp+' XP · '+tr('penalty','惩罚')+' '+penalty).join('\n');
 }catch(err){answer=String(err.message);}
 await draw();
});
