// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Все настройки модуля в одном месте. Ключи, области и значения по умолчанию прежние — сохранённые у пользователя значения не теряются.
// В стандартном окне Foundry (раздел модуля) видны только настройки самого модуля (MODULE). Остальные разложены по темам в WINDOWS:
// порядок ключей здесь — порядок на экране, строка с «# » — подзаголовок. Новую настройку надо объявить через def и вписать в одну из вкладок.
import { ID } from "./core.js";
import { NEW_BIOMES } from "./gen.js";
import { tr, setLang } from "./i18n.js";

const amounts = { none: "Нет", rare: "Мало (×0,5)", normal: "Обычно", many: "Много (×2)", huge: "Очень много (×3)" };
const rarity = { none: "Нет", trace: "Почти нет (около 1%)", rare: "Редко (×0,5)", normal: "Обычно", many: "Много (×2)", huge: "Повсюду (×3)" };
export const BIOME_NAMES = { water: "Вода (моря, озёра, болота)", mountain: "Горы", forest: "Обычные леса", plains: "Поля и равнины", desert: "Пустыня", snow: "Снежный биом" };

// Настройки самого модуля: показываются прямо в разделе ProcWorld стандартного окна настроек
const MODULE = new Set(["language", "cleanup", "progress"]);

export const WINDOWS = {
  world: { title: "ProcWorld: карта мира", icon: "fa-solid fa-earth-europe", tabs: {
    main: { label: "Основное", icon: "fa-solid fa-map", keys: ["seed", "hexMiles", "fog"] },
    biomes: { label: "Биомы", icon: "fa-solid fa-tree", keys: ["# Обычные биомы", ...Object.keys(BIOME_NAMES).map(k => `biome_${k}`), "# Волшебные и мёртвые земли", "fey", "blight",
      "# Новые биомы", "newBiomes", ...Object.keys(NEW_BIOMES).map(k => `nb_${k}`)] },
    places: { label: "Места на карте", icon: "fa-solid fa-city", keys: ["# Поселения", "cities", "villages", "megaCities", "megaRuins", "# Подземелья", "dungeons"] },
    travel: { label: "Путешествия", icon: "fa-solid fa-route", keys: ["travel", "rations", "water", "travelEvents"] }
  } },
  maps: { title: "ProcWorld: карты местности", icon: "fa-solid fa-map-location-dot", tabs: {
    main: { label: "Основное", icon: "fa-solid fa-ruler-combined", keys: ["mapSize", "exitRange"] },
    nature: { label: "Природа", icon: "fa-solid fa-tree", keys: ["decorDensity", "biomeBlend", "cliffDown", "underwater"] },
    structures: { label: "Структуры", icon: "fa-solid fa-landmark", keys: ["# В глуши", "structAmount", "# В поселениях", "wealthMode", "ports", "siege", "questBoards", "questCount"] },
    view: { label: "Отображение", icon: "fa-solid fa-eye", keys: ["roofs", "bridgeStyle", "fogStyle", "windowRange", "lights"] }
  } },
  dungeons: { title: "ProcWorld: подземелья", icon: "fa-solid fa-dungeon", tabs: {
    main: { label: "Основное", icon: "fa-solid fa-dungeon", keys: ["dunStyle", "dunFloorsMin", "dunFloorsMax", "dunRooms", "dunKeep"] },
    content: { label: "Опасность и награды", icon: "fa-solid fa-gem", keys: ["# Опасность", "dunDifficulty", "dunFloorStep", "dungeonAmount", "dunTraps", "# Награды", "dunTreasure", "dunReward", "dunSecrets"] },
    each: { label: "Отдельные подземелья", icon: "fa-solid fa-list", keys: [], extra: true }
  } },
  creatures: { title: "ProcWorld: существа и население", icon: "fa-solid fa-paw", tabs: {
    main: { label: "Основное", icon: "fa-solid fa-people-group", keys: ["# Опасность", "worldLevel", "danger", "# Жители", "crowd"] },
    animals: { label: "Звери", icon: "fa-solid fa-horse", keys: ["animalGroups", "predators", "packMin", "packMax", "herdMin", "herdMax"] },
    monsters: { label: "Чудовища и нежить", icon: "fa-solid fa-dragon", keys: ["monsters", "undead", "undeadAmount", "magicAmount"] }
  } },
  ai: { title: "ProcWorld: ИИ существ", icon: "fa-solid fa-brain", tabs: {
    main: { label: "Общее", icon: "fa-solid fa-power-off", keys: ["life", "autoCombat", "# Нагрузка на компьютер", "aiTick", "aiPaths", "aiRadius"] },
    people: { label: "Жители", icon: "fa-solid fa-person-walking", keys: ["aiPeople", "aiPeopleTavern", "aiPeopleSpeed", "aiPeopleReact", "aiPeopleReactRange", "aiPeoplePanic"] },
    monsters: { label: "Чудовища и нежить", icon: "fa-solid fa-dragon", keys: ["aiMonsters", "undeadHunt", "aiMonsterRoam", "aiMonsterChase"] },
    animals: { label: "Обычные животные", icon: "fa-solid fa-horse", keys: ["aiAnimals", "aiAnimalFlee", "fleeDistance", "fleeSpeed"] },
    predators: { label: "Опасные животные", icon: "fa-solid fa-paw", keys: ["aiPredators", "aiPredatorPack", "aiPredatorChase", "aiPredatorWounded"] }
  } },
  stealth: { title: "ProcWorld: скрытность", icon: "fa-solid fa-eye-slash", tabs: {
    main: { label: "Проверка", icon: "fa-solid fa-dice-d20", keys: ["stealthCheck", "stealthRoll", "stealthWait", "noticeMode", "checkInterval"] },
    range: { label: "Дистанции", icon: "fa-solid fa-ruler", keys: ["noticeAuto", "checkTo", "warnFrom", "warnTo", "nightSight"] }
  } },
  economy: { title: "ProcWorld: торговля и строительство", icon: "fa-solid fa-coins", tabs: {
    trade: { label: "Торговля и добыча", icon: "fa-solid fa-coins", keys: ["traderWho", "traderWealth", "# Ассортимент", "sellPotions", "sellAmmo", "sellWeapons", "sellArmor", "sellGoods", "# Добыча", "lootAmount"] },
    build: { label: "Строительство", icon: "fa-solid fa-trowel-bricks", keys: ["buildWho", "buildPay", "buildClock"] }
  } }
};

// { ключ, параметры регистрации }; место в окнах задаёт WINDOWS
const S = [];
const def = (key, cfg) => S.push({ key, cfg });

export function registerSettings({ sync }) {
  S.length = 0;
  // 0.46: язык модуля — регистрируется первым, чтобы перевести остальные настройки
  game.settings.register(ID, "language", { scope: "world", config: false, type: String, default: "ru", choices: { ru: "Русский", en: "English" } });
  setLang(game.settings.get(ID, "language"));
  const redraw = () => sync?.();
  // ---------------- Мир и карта
  def("seed", { scope: "world", type: Number, default: 0, name: "Зерно (сид) мира", hint: "0 = выбрать случайно при первом создании карты. Меняйте только до начала игры: с новым зерном получится другой мир.", danger: "Смена зерна меняет весь мир: новые гексы будут генерироваться по-другому. Уже созданные карты останутся, но могут не совпасть с картой мира." });
  def("cleanup", { scope: "world", type: String, default: "ask", name: "Удаление пустых карт", hint: "Что делать с картой местности, на которой не осталось игроков. Карты подземелий удаляются, только если это разрешено в окне подземелий.",
    choices: { ask: "Спрашивать мастера", always: "Удалять сразу", never: "Никогда не удалять" } });
  def("exitRange", { scope: "world", type: Number, default: 20, name: "Выход на карту мира (клеток от края)", hint: "Игроки могут выйти на карту мира, подойдя к краю карты ближе этого расстояния. 0 = с любого места." });
  def("fog", { scope: "world", type: Boolean, default: true, name: "Туман войны на карте мира", hint: "Игроки видят только гекс отряда, соседние гексы и те, где отряд уже был. Мастер видит всё.", onChange: redraw });
  def("hexMiles", { scope: "world", type: Number, default: 15, name: "Миль в одном гексе", hint: "Масштаб карты мира. По умолчанию 15 миль. Влияет на сообщения о пути и расходе провизии.", range: { min: 1, max: 60, step: 1 } });
  def("language", { scope: "world", requiresReload: true, type: String, default: "ru", name: "Язык модуля", choices: { ru: "Русский", en: "English" },
    hint: "Язык окон, кнопок и сообщений ProcWorld. После смены перезагрузите мир (F5). Названия мест, имена и описания пока остаются русскими." });
  def("bridgeStyle", { scope: "world", type: String, default: "path", name: "Вид мостов", onChange: redraw,
    hint: "Как выглядят деревянные и каменные мосты через реки и озёра. «Как тропа» — настил повторяет форму дороги, как раньше. «Прямой настил» — ровный прямой мост с перилами от тропы до тропы. Меняется сразу на всех картах, пересоздавать сцены не нужно.",
    choices: { path: "Как тропа (прежний вид)", straight: "Прямой настил" } });
  def("mapSize", { scope: "world", type: String, default: "2500", name: "Размер карт гексов",
    hint: "Сторона карты гекса в футах. Меньшая карта быстрее создаётся и легче для компьютера; города, деревни и мегаполисы подгоняются под её размер. Действует на новые карты; уже созданные не меняются (удалите сцену гекса, чтобы пересоздать её в новом размере).",
    choices: { "2500": "2500 футов (500×500 клеток)", "1250": "1250 футов (250×250 клеток)", "625": "625 футов (125×125 клеток)" } });
  def("progress", { scope: "world", type: Boolean, default: true, name: "Показывать ход генерации всем", hint: "Пока создаётся новая карта, у всех игроков и мастера на экране предупреждение и полоса настоящего хода генерации." });

  // ---------------- Биомы
  def("blight", { scope: "world", type: Number, default: 0.65, name: "Мёртвые земли", hint: "Влияет на карту мира и на новые локации; уже созданные карты не меняются.",
    choices: { 0: "Нет", 0.807: "Почти нет (около 1%)", 0.68: "Редко", 0.65: "Обычно", 0.55: "Много (×2)", 0.51: "Повсюду (×3)" }, onChange: redraw });
  def("fey", { scope: "world", type: Number, default: 0.65, name: "Лес фей", hint: "Влияет на карту мира и на новые локации; уже созданные карты не меняются.",
    choices: { 0: "Нет", 0.808: "Почти нет (около 1%)", 0.69: "Редко", 0.65: "Обычно", 0.57: "Много (×2)", 0.51: "Повсюду (×3)" }, onChange: redraw });
  for (const [key, name] of Object.entries(BIOME_NAMES)) def(`biome_${key}`, { scope: "world", type: String, default: "normal", name,
    hint: "Доля биома на карте мира и в новых локациях.", choices: rarity, onChange: redraw });
  def("biomeBlend", { scope: "world", type: String, default: "normal", name: "Переходные зоны между биомами",
    hint: "Насколько глубоко объекты соседнего биома заходят на гекс у общей границы. Внутри гекса, окружённого своим биомом, чужих объектов нет.",
    choices: { narrow: "Узкие", normal: "Обычные", wide: "Широкие" } });
  // новые биомы (0.41): касаются только гексов, которые впервые откроют после включения. Уже созданные карты не меняются.
  def("newBiomes", { scope: "world", type: Boolean, default: true, name: "Новые биомы и горный рельеф",
    hint: "Болота, кровавые топи, джунгли, хвойные леса, выжженные земли, вулканы, вулканические и туманные острова, ярусы гор со скалами и тропами, айсберги, корабли по торговым путям. Уже посещённые гексы остаются прежними.", onChange: redraw });
  for (const [key, name] of Object.entries(NEW_BIOMES)) def(`nb_${key}`, { scope: "world", type: String, default: "normal", name: `Новый биом: ${name}`,
    hint: "Доля биома на карте мира и в новых локациях (действует, если новые биомы включены).", choices: { none: "Нет", rare: "Редко", normal: "Обычно", many: "Много", huge: "Повсюду" }, onChange: redraw });
  def("cliffDown", { scope: "world", type: Boolean, default: true, name: "Спуск с уступа сквозь скалу",
    hint: "Отвесные уступы гор (новые карты) — односторонние стены: сверху вниз пройти можно (спрыгнуть), снизу вверх нельзя — только по тропе со ступенями. Действует на карты, созданные после изменения." });
  def("underwater", { scope: "world", type: Boolean, default: true, name: "Подводные локации",
    hint: "На водных гексах (новых) есть место погружения: плот или причал. Оттуда кнопкой «Погрузиться» герои спускаются на морское дно — четыре уровня глубины, состояние сохраняется." });

  // ---------------- Поселения
  const amount = (key, name, d, max, step, hint = "Штук на 100 гексов суши; 0 = нет. Лучше задать до начала игры.") =>
    def(key, { scope: "world", type: Number, default: d, name, hint, range: { min: 0, max, step }, onChange: redraw });
  amount("cities", "Количество городов", 2.5, 20, 0.5);
  def("megaCities", { scope: "world", type: String, default: "normal", name: "Мегаполисы", onChange: redraw,
    hint: "Часть городов — огромные столицы почти на всю карту гекса: внешняя стена, стена верхнего города, несколько рынков, втрое больше домов. На карте мира отмечены крупным значком и золотым названием. Действует на ещё не посещённые города. На слабых компьютерах лучше «Редко» или «Нет»: в мегаполисе около 10 тысяч стен.",
    choices: { none: "Нет", rare: "Редко (1 из 10 городов)", normal: "Иногда (1 из 4 городов)", many: "Часто (каждый второй город)", all: "Все города" } });
  def("megaRuins", { scope: "world", type: String, default: "normal", name: "Заброшенные мегаполисы", onChange: redraw,
    hint: "Часть мегаполисов — огромные руины: провалившиеся крыши, заросшие улицы, нежить и чудовища вместо жителей. На карте мира отмечены значком руин. Действует на ещё не посещённые мегаполисы.",
    choices: { none: "Нет", rare: "Редко (15%)", normal: "Иногда (30%)", many: "Часто (половина)" } });
  amount("villages", "Количество деревень (рядом с городами их больше)", 6, 30, 1);
  def("wealthMode", { scope: "world", type: String, default: "auto", name: "Достаток поселений",
    hint: "Авто: достаток зависит от размера, географии (порт, река, торговые пути), биома и случайности. Иначе все новые поселения сдвигаются к выбранному уровню.",
    choices: { auto: "Авто (по географии)", poorer: "Беднее обычного", richer: "Богаче обычного", fixed1: "Все нищие", fixed4: "Все средние", fixed7: "Все очень богатые" } });
  def("ports", { scope: "world", type: Boolean, default: true, name: "Портовые города и рыбацкие деревни", hint: "Город у моря или большого озера строится с гаванью, причалами и кораблями; деревня у воды — рыбацкая. Портов вдали от воды не бывает." });
  def("questBoards", { scope: "world", type: Boolean, default: true, name: "Доски объявлений", hint: "В новых городах и деревнях у рынка (или колодца) ставится доска объявлений с заданиями. Игроки получают задания, только открыв доску." });
  def("questCount", { scope: "world", type: Number, default: 5, name: "Объявлений на доске (город)", hint: "В деревне примерно вдвое меньше.", range: { min: 1, max: 12, step: 1 } });

  // ---------------- Строительство (0.44)
  def("buildWho", { scope: "world", type: String, default: "players", name: "Строительство: кто строит",
    hint: "Кнопка «Строительство» (молоток) на карте местности. Игроки размечают место сами, мастер видит каждую постройку в чате и может её снести.",
    choices: { gm: "Только мастер", players: "Мастер и игроки" } });
  def("buildPay", { scope: "world", type: String, default: "choose", name: "Строительство: оплата",
    hint: "Чем герои платят за постройку. Цены мастер меняет в окне «Строительство» → «Цены». Мастер всегда может построить бесплатно.",
    choices: { choose: "Золотом или ресурсами — на выбор", gold: "Только золотом", res: "Только ресурсами", free: "Бесплатно (мастер решает сам)" } });
  def("buildClock", { scope: "world", type: String, default: "time", name: "Строительство: смена суток",
    hint: "Когда лесопилка, ферма и другие постройки дают доход. «Игровое время» — по часам мира Foundry, когда мастер двигает время. «Вручную» — только по кнопке «Прошли сутки».",
    choices: { time: "Игровое время мира", manual: "Вручную, кнопкой мастера" } });

  // ---------------- Торговля
  const choice = (key, name, hint, choices, d = "normal") => def(key, { scope: "world", type: String, default: d, name, hint, choices });
  choice("traderWho", "Кто торгует", "У кого расширенный инвентарь на новых картах. Торговец-купец продаёт всё, кузнец оружие и доспехи, знахарь зелья, трактирщик еду.",
    { merchants: "Только торговцы-купцы", craft: "Купцы, кузнецы, знахари и трактирщики" }, "craft");
  choice("traderWealth", "Богатство торговцев", "Во сколько раз больше предметов и денег, чем у обычного жителя. Дополнительно умножается на достаток поселения.",
    { poor: "Бедные (×5)", normal: "Обычные (×10)", rich: "Богатые (×20)", vrich: "Очень богатые (×40)" });
  choice("sellPotions", "Зелья", "Количество зелий в ассортименте.", amounts);
  choice("sellAmmo", "Боеприпасы", "Стрелы, болты и другие боеприпасы.", amounts);
  choice("sellWeapons", "Оружие", "Количество видов оружия.", amounts);
  choice("sellArmor", "Доспехи", "Доспехи и щиты.", amounts);
  choice("sellGoods", "Прочие товары", "Инструменты, одежда, снаряжение и еда.", amounts);
  choice("lootAmount", "Добыча у существ", "Монеты и предметы на людях, чудовищах и зверях (еда, шкуры). Действует на новых существ.", amounts);

  // ---------------- Структуры
  choice("structAmount", "Постройки в глуши", "Хижины, башни, лагеря, святилища, каменные круги и руины на картах без поселений.", amounts);
  choice("decorDensity", "Детализация природы", "Сколько деревьев, кустов, камней и мелких объектов на новых картах. Больше — красивее, но тяжелее для слабых компьютеров.",
    { low: "Меньше", normal: "Обычно", high: "Больше" });
  def("siege", { scope: "world", type: Boolean, default: true, name: "Осадные орудия на стенах", hint: "Баллисты, катапульты и посты на башнях и широких участках городских стен (новые города)." });

  // ---------------- Путешествия и события
  def("travel", { scope: "world", type: Boolean, default: true, name: "Сообщения о переходах между гексами", hint: "Когда отряд переходит на соседний гекс карты мира, мастер получает сообщение о пройденном пути и расходе провизии." });
  def("rations", { scope: "world", type: Number, default: 1, name: "Сухпайков на героя за переход", hint: "Сколько дневных рационов списывается за один гекс на каждого героя. Можно дробное (0,5 — полдня пути).", range: { min: 0, max: 3, step: 0.25 } });
  def("water", { scope: "world", type: Number, default: 1, name: "Воды (бурдюков) на героя за переход", hint: "В пустыне и мёртвых землях расход воды удваивается.", range: { min: 0, max: 3, step: 0.25 } });
  def("travelEvents", { scope: "world", type: Number, default: 30, name: "Случайные события в пути (%)", hint: "Шанс события на каждом переходе. События видит только мастер и сам решает, что с ними делать. 0 = выключено.", range: { min: 0, max: 100, step: 5 } });

  // ---------------- Население
  const number = (key, name, hint, d, min, max, step = 1) => def(key, { scope: "world", type: Number, default: d, name, hint, range: { min, max, step } });
  number("worldLevel", "Опасность мира (уровень 1–20)", "Какого уровня опасные существа появляются на новых картах. 0 = по среднему уровню героев игроков. Травоядные и нейтральные не зависят.", 0, 0, 20);
  choice("danger", "Сила опасных существ", "Потолок опасности (CR) для зверей, чудовищ и нежити относительно уровня отряда.",
    { easy: "Слабые (×0,5)", normal: "Обычные", hard: "Сильные (×1,5)", deadly: "Смертельные (×2)" });
  choice("crowd", "Плотность толпы в поселениях", "Сколько безымянных жителей гуляет по улицам, рынкам и полям на новых картах деревень и городов. На слабых компьютерах уменьшите: меньше токенов — быстрее карта. Торговцы, мастера и известные жители остаются всегда.",
    { none: "Без толпы", p25: "Очень редкая (25%)", p50: "Редкая (50%)", p75: "Поменьше (75%)", normal: "Обычная", p150: "Густая (150%)" }, "normal");
  number("animalGroups", "Звери: групп на карте", "Сколько стай, стад и одиночек на новой карте глуши или руин.", 7, 0, 30);
  number("packMin", "Стая хищников: от", "Волки, шакалы, крысы и другие стайные. Сильные звери (CR 1 и выше) ходят меньшими группами.", 3, 1, 20);
  number("packMax", "Стая хищников: до", "", 6, 1, 20);
  number("herdMin", "Стадо травоядных: от", "Олени, кабаны, лошади и другие стадные.", 4, 1, 20);
  number("herdMax", "Стадо травоядных: до", "", 8, 1, 20);
  choice("predators", "Звери: доля опасных", "Сколько групп будут хищниками.",
    { natural: "Как получится", none: "Нет", few: "Мало (около 20%)", half: "Половина", most: "Большинство (около 80%)", all: "Все" }, "natural");
  number("monsters", "Чудовища в глуши", "Бродячие чудовища на новой карте глуши или руин (кроме мёртвых земель и леса фей).", 0, 0, 30);
  choice("undeadAmount", "Количество нежити", "На новых картах. Владыка мёртвого города всегда один.", amounts);
  def("undead", { scope: "world", type: String, default: "all", name: "Где появляется нежить", hint: "Действует на новые локации. Мёртвые земли населены нежитью всегда.",
    choices: { all: "Везде (вне мёртвых земель — понемногу)", dead: "Только в мёртвых землях" } });
  choice("magicAmount", "Волшебные существа", "Лес фей: количество на новых картах.", amounts);

  // ---------------- Скрытность
  def("stealthCheck", { scope: "world", type: Boolean, default: true, name: "Проверка Скрытности", hint: "Герой в зоне обнаружения проверяет Скрытность против пассивного Восприятия существ. Если выключено, его замечают сразу, как только он виден." });
  def("stealthRoll", { scope: "world", type: String, default: "player", name: "Кто бросает Скрытность",
    hint: "Игрок: мастер получает список существ, которые могут заметить героя, а игрок сам бросает проверку по кнопке в чате; кто заметил, видит только мастер. Автоматически: как раньше, модуль бросает за игрока.",
    choices: { player: "Игрок бросает сам (по запросу)", auto: "Автоматический бросок (как раньше)" } });
  def("stealthWait", { scope: "world", type: Number, default: 30, name: "Ожидание броска игрока (секунд)", hint: "Пока игрок не бросил, существа его не замечают (если он не подошёл вплотную). После этого срока запрос можно повторить.", range: { min: 10, max: 180, step: 5 } });
  def("noticeMode", { scope: "world", type: String, default: "each", name: "Как проверяют Скрытность", hint: "Отдельно: каждое существо сравнивает бросок со своим пассивным Восприятием. Группой: по лучшему Восприятию стаи, реагируют вместе.",
    choices: { each: "Для каждого существа", group: "Для группы существ" } });
  const slider = (key, name, hint, d, min, max, step = 5) => def(key, { scope: "world", type: Number, default: d, name, hint, range: { min, max, step } });
  slider("warnFrom", "Предупреждение: от (футы)", "Мастер получает предупреждение о возможном обнаружении, когда герой между «от» и «до».", 90, 0, 300);
  slider("warnTo", "Предупреждение: до (футы)", "0 в обоих пунктах отключает предупреждения.", 115, 0, 300);
  slider("noticeAuto", "Замечают всегда ближе (футы)", "Ближе этого расстояния замечают всегда, если нет стены.", 15, 5, 60);
  slider("checkTo", "Зона проверки до (футы)", "Дальше этого расстояния существа героя не замечают.", 90, 15, 300);
  slider("checkInterval", "Повторная проверка не чаще (секунд)", "Существо (или группа) проверяет героя заново не раньше этого срока.", 60, 10, 300, 10);
  slider("nightSight", "Ночное зрение опасных существ (раз)", "Во сколько раз дальше замечают героев хищники, нежить и чудовища, когда стемнело. 1 = без изменений.", 2.5, 1, 3, 0.5);

  // ---------------- Отображение
  def("lights", { scope: "world", type: Boolean, default: true, name: "Свет от очагов, свечей и факелов", hint: "Огни не гаснут, когда на карте наступает ночь. Если карта тормозит, отключите; уже созданный свет можно удалить вручную." });
  def("roofs", { scope: "world", type: String, default: "on", name: "Крыши зданий", hint: "Крыша видна, пока герой снаружи; у окна она становится полупрозрачной, внутри здания исчезает. Мастер видит крыши полупрозрачными.",
    choices: { on: "Показывать", off: "Не показывать" } });
  def("windowRange", { scope: "world", type: Number, default: 10, name: "Окна: видно внутрь с расстояния (футы)", hint: "Через окно видно помещение только вблизи. Действует на окна новых карт и (при первом открытии) старых.", range: { min: 5, max: 30, step: 5 } });
  def("fogStyle", { scope: "world", type: String, default: "terrain", name: "Неисследованные области",
    hint: "Как выглядит туман войны на картах местности. «Силуэты» оставляют видимыми очертания местности и крыши за пределами обзора, не раскрывая существ, предметы и помещения.",
    choices: { terrain: "Силуэты местности и крыш", dark: "Тёмный туман (стандарт Foundry)" } });

  // ---------------- ИИ: нагрузка (те же значения меняются и в панели NPC)
  number("aiTick", "Такт ИИ (мс)", "Как часто существа принимают решения. Больше — легче для компьютера мастера, но реакция медленнее.", 1000, 250, 5000, 50);
  number("aiPaths", "Поисков пути за такт", "Сколько существ за один такт могут искать дорогу. Меньше — легче для компьютера.", 16, 2, 60);
  number("aiRadius", "Радиус активности (клеток)", "Существа дальше этого расстояния от героев стоят на месте.", 70, 20, 250, 5);

  // ---------------- ИИ: люди
  def("life", { scope: "world", type: Boolean, default: true, name: "ИИ включён (общий выключатель)", hint: "Главный выключатель поведения всех существ. Работает у мастера, пока открыта карта поселения, гекса или подземелья." });
  def("aiPeople", { scope: "world", type: Boolean, default: true, name: "Жители живут по распорядку", hint: "Днём ходят на работу, на рынок, в таверну и в гости; вечером возвращаются домой, ночью спят." });
  def("aiPeopleReact", { scope: "world", type: Boolean, default: true, name: "Обращают внимание на героев", hint: "Нейтральный или дружелюбный житель останавливается и поворачивается к подошедшему герою, а когда тот отходит, продолжает свои дела." });
  def("aiPeopleReactRange", { scope: "world", type: Number, default: 10, name: "Дистанция внимания (футы)", hint: "На каком расстоянии житель замечает подошедшего героя. Друзья города замечают чуть дальше.", range: { min: 5, max: 30, step: 5 } });
  def("aiPeopleTavern", { scope: "world", type: Boolean, default: true, name: "Вечером — в таверну", hint: "Часть жителей перед сном заходит в таверну." });
  def("aiPeopleSpeed", { scope: "world", type: Number, default: 1, name: "Скорость ходьбы жителей", hint: "Множитель скорости спокойной ходьбы (клеток в секунду).", range: { min: 0.5, max: 2, step: 0.25 } });
  def("aiPeoplePanic", { scope: "world", type: Boolean, default: true, name: "Прячутся от опасности", hint: "Рядом бой, нежить или хищник — жители бегут домой или прочь." });

  // ---------------- ИИ: монстры
  def("aiMonsters", { scope: "world", type: Boolean, default: true, name: "Монстры и нежить действуют сами", hint: "Замечают героев, преследуют и нападают." });
  def("undeadHunt", { scope: "world", type: Boolean, default: true, name: "Нежить идёт на героев", hint: "Нежить замечает героев, идёт к ним и нападает." });
  def("aiMonsterRoam", { scope: "world", type: Boolean, default: true, name: "Бродячие чудовища патрулируют", hint: "Пока героев не видно, бродячие чудовища понемногу перемещаются." });
  def("aiMonsterChase", { scope: "world", type: Number, default: 150, name: "Дальность погони (футы)", hint: "Дальше этого расстояния монстр прекращает преследование и возвращается.", range: { min: 30, max: 400, step: 10 } });
  def("autoCombat", { scope: "world", type: String, default: "start", name: "Нападение опасных существ", hint: "Что происходит, когда враждебное существо подошло к героям вплотную (касается и опасных животных).",
    choices: { start: "Создать бой, бросить инициативу и начать", add: "Только создать бой и добавить участников", off: "Ничего (решает мастер)" } });

  // ---------------- ИИ: обычные животные
  def("aiAnimals", { scope: "world", type: Boolean, default: true, name: "Животные действуют сами", hint: "Травоядные и мелкая живность пасутся стадом и убегают от героев." });
  slider("fleeDistance", "Побег: дистанция (футы)", "Напуганный зверь убегает, пока не окажется так далеко от героя.", 120, 30, 300);
  slider("fleeSpeed", "Побег: скорость (клеток в секунду)", "Для зверя со скоростью 30 футов; более быстрые бегут быстрее, но не более 6 клеток.", 3.5, 1, 6, 0.5);
  def("aiAnimalFlee", { scope: "world", type: Boolean, default: true, name: "Убегают от героев", hint: "Если выключить, животные спокойно пасутся рядом с героями." });

  // ---------------- ИИ: опасные животные
  def("aiPredators", { scope: "world", type: Boolean, default: true, name: "Хищники действуют сами", hint: "Волки, медведи и другие опасные звери замечают героев и нападают." });
  def("aiPredatorPack", { scope: "world", type: Boolean, default: true, name: "Стая нападает вместе", hint: "Если один зверь заметил героя, вся стая идёт в атаку." });
  def("aiPredatorChase", { scope: "world", type: Number, default: 120, name: "Дальность погони (футы)", hint: "Дальше этого расстояния хищник бросает погоню.", range: { min: 30, max: 400, step: 10 } });
  def("aiPredatorWounded", { scope: "world", type: Number, default: 25, name: "Отступают при ранении (% хитов)", hint: "Раненый хищник вне боя уходит от героев. 0 = никогда.", range: { min: 0, max: 75, step: 5 } });

  // ---------------- Подземелья
  amount("dungeons", "Количество подземелий", 8, 40, 1);
  number("dunFloorsMin", "Этажей: от", "Минимальное число этажей нового подземелья.", 1, 1, 10);
  number("dunFloorsMax", "Этажей: до", "Максимальное число этажей (до 10). Каждый следующий этаж опаснее.", 3, 1, 10);
  choice("dunDifficulty", "Общая сложность", "Множитель опасности существ, ловушек и замков на всех этажах.",
    { easy: "Лёгкая (×0,6)", normal: "Обычная", hard: "Тяжёлая (×1,4)", deadly: "Смертельная (×1,8)" });
  number("dunFloorStep", "Рост опасности на этаж (%)", "На сколько процентов растёт потолок опасности с каждым этажом вниз (ориентир: 1 этаж безопасный, 10 — кульминация).", 25, 0, 100, 5);
  choice("dunStyle", "Стиль архитектуры", "Авто: по биому и случайности. Можно задать один стиль для всех новых подземелий.",
    { auto: "Авто", ruins: "Древние руины", fortress: "Подземная крепость", mine: "Заброшенная шахта", crypt: "Крипта", catacombs: "Катакомбы", caves: "Пещерный комплекс", temple: "Храм", lab: "Магическая лаборатория", city: "Подземный город", lair: "Логово чудовищ", prison: "Заброшенная тюрьма", sanctum: "Древнее святилище" }, "auto");
  def("dunKeep", { scope: "world", type: Boolean, default: true, name: "Сохранять подземелья", hint: "Карты подземелий не удаляются, когда игроки уходят: открытые двери, сработавшие ловушки, убитые и собранная добыча остаются. Перегенерировать можно вручную в этом окне." });
  number("dunRooms", "Комнат на этаж", "Сколько комнат пытается построить генератор.", 20, 6, 40);
  choice("dungeonAmount", "Количество противников", "Сколько чудовищ в новых подземельях.", amounts);
  choice("dunTraps", "Плотность ловушек", "Ловушки видны только мастеру; сложность растёт с этажом.", amounts);
  choice("dunSecrets", "Секретные комнаты", "Тайники и потайные двери (Foundry «секретная дверь» — игроки её не видят).", amounts);
  choice("dunTreasure", "Количество сокровищ", "Сундуки и тайники на этаже.", amounts);
  choice("dunReward", "Качество наград", "Ценность добычи относительно риска этажа.", { low: "Скромные", normal: "По риску", high: "Щедрые" });

  for (const s of S) { // перевод названий, подсказок и вариантов
    for (const k of ["name", "hint", "danger"]) if (s.cfg[k]) s.cfg[k] = tr(s.cfg[k]);
    if (s.cfg.choices) s.cfg.choices = Object.fromEntries(Object.entries(s.cfg.choices).map(([k, v]) => [k, tr(v)]));
    game.settings.register(ID, s.key, { ...s.cfg, config: MODULE.has(s.key) });
  }
  for (const w of Object.values(WINDOWS)) { w.title = tr(w.title); for (const t of Object.values(w.tabs ?? {})) { t.label = tr(t.label); t.keys = t.keys.map(k => k.startsWith("# ") ? `# ${tr(k.slice(2))}` : k); } }

  // Служебные (без интерфейса)
  game.settings.register(ID, "welcome", { scope: "client", config: true, type: Boolean, default: true, name: tr("Окно ProcWorld при запуске мира"), hint: tr("Приветствие мастера: как настроить модуль и что нового.") });
  game.settings.register(ID, "fastMap", { scope: "client", config: true, type: Boolean, default: true, name: tr("Быстрая отрисовка карты"), hint: tr("Карта рисуется готовыми плитками, а не заново каждый кадр: FPS выше. Выключите, если карта отображается неправильно. Настройка своя у каждого игрока."), onChange: () => redraw() });
  game.settings.register(ID, "welcomeOff", { scope: "client", config: false, type: String, default: "" });
  game.settings.register(ID, "chatVersion", { scope: "world", config: false, type: String, default: "" });
  game.settings.register(ID, "state", { scope: "world", config: false, type: Object, default: {} });
  game.settings.register(ID, "aiPaused", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.register(ID, "quests", { scope: "world", config: false, type: Object, default: {} });
  game.settings.register(ID, "dungeonOverrides", { scope: "world", config: false, type: Object, default: {} });
}

// Настройки окна (или одной его вкладки) в порядке показа
export const settingsOf = (win, tab) => Object.entries(WINDOWS[win].tabs).filter(([k]) => !tab || k === tab).flatMap(([, t]) => t.keys).map(k => S.find(s => s.key === k)).filter(Boolean);
export const allSettings = () => S.slice();
export const isModuleSetting = key => MODULE.has(key);
