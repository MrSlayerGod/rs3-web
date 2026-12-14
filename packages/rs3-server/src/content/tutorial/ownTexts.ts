import type { SentText, TextFile } from "./texts.ts";
import { Item, Person } from "./ids.ts";

/**
 * The tutorial in our own words, for who has no recording of the game (texts.ts). Written from what each step asks of the
 * player (docs/formats/tutorial.md §5), not from the game's lines; only the order and the kind of the pages are the recorded ones,
 * as the steps name pages by number. A page starts with the code of a mood (dialogue.ts).
 */
type Page = TextFile["conversations"][number]["pages"][number];
const HAPPY = 1, NEUTRAL = 2, ASKING = 3, CONFUSED = 5, LAUGHING = 7, SCARED = 11, SHOCKED = 13, CALM = 310;

const by = (npc: number) => (text: string, mood = CALM): Page => ({ kind: "npc", npc, text: `<p=${mood}>${text}` });
const me = (text: string, mood = CALM): Page => ({ kind: "player", text: `<p=${mood}>${text}` });
const thing = (text: string, ...items: number[]): Page => ({ kind: "object", text, items: items.map((id) => ({ id })) });
const box = (text: string): Page => ({ kind: "message", text });
const ask = (text: string, ...options: string[]): Page => ({ kind: "choices", text, options });

const guide = by(Person.guide), survival = by(Person.survival), chef = by(Person.chef), quests = by(Person.quests), mining = by(Person.miner), combat = by(Person.combat);
const finance = by(Person.finance), prayer = by(Person.prayer), ironman = by(Person.ironman), magic = by(Person.magic), adventure = by(Person.adventureGuide);

const MODES_OR_NOT = ask("What would you like to know?", "What are the ironman modes?", "I want to change my game mode.", "Nothing, thanks.");
const WHICH_MODE = ask("Which mode shall I explain?", "Standard.", "Ironman.", "Hardcore ironman.", "Group ironman.", "Something else.");

const CONVERSATIONS: Record<string, Page[]> = {
  "tut6_guide@0": [
    guide("Hello, and welcome! This little island is a safe place to learn how everything works.", HAPPY),
    guide("My friends are spread over it. Each of them teaches you one thing, and then sends you on."),
    guide("The arrow shows where to go next. Through that door, for a start: click on it to open it."),
  ],
  "tut6_survival@8": [
    survival("You must be the new one! I teach people how to look after themselves outdoors.", HAPPY),
    survival("This window has all your skills. Whatever you do often, you get better at.", HAPPY),
    thing("She gives you a small fishing net.", Item.net),
    survival("With that you can catch your own lunch. The water here is full of shrimp.", HAPPY),
    survival("But a tool is in the way when you carry it in your hands. It belongs on your tool belt.", HAPPY),
    box("Your backpack holds what you carry. Right-click the net in it and choose to add it to your tool belt."),
  ],
  "tut6_survival@12": [survival("Good. Now click on the bubbles in the water to start fishing.")],
  "tut6_survival@14": [thing("You catch some shrimp.", Item.rawShrimp), survival("Well done! Come and talk to me.", HAPPY)],
  "tut6_survival@14.2": [
    me("I have caught some shrimp.", HAPPY),
    survival("Nice ones. Nobody should eat them raw, though."),
    survival("So we need a fire, and for a fire we need wood. Take this and cut down a tree."),
    thing("She gives you a hatchet. Add it to your tool belt too.", Item.hatchet),
    survival("The tree beside us will do. Click on it to chop it."),
  ],
  "tut6_survival@18": [thing("You get some logs.", Item.logs), survival("That was quick! Talk to me again.")],
  "tut6_survival@18.2": [
    survival("Those logs will burn nicely.", HAPPY),
    thing("She gives you a tinderbox, for your tool belt.", Item.tinderbox),
    survival("Put it on your belt, and then set fire to the logs."),
    box("Right-click the logs in your backpack and choose Light."),
  ],
  "tut6_survival@22": [
    thing("The logs catch fire.", Item.tinderbox),
    survival("Lovely and warm. Now for the shrimp."),
    survival("Click on the shrimp in your backpack, and then on the fire."),
  ],
  "tut6_survival@28": [
    thing("You cook the shrimp.", Item.shrimp),
    survival("That smells good! You can fish, chop, light a fire and cook. You won't go hungry out there.", HAPPY),
    survival("There is nothing more that I can teach you today. Go through the gate, to the chef in his house."),
  ],
  "tut6_chef@32": [
    chef("Come in, come in! You smell of smoke and fish. Then you have met my neighbour.", HAPPY),
    me("She showed me how to cook shrimp."),
    chef("On a fire! Like a goblin! In my kitchen you learn to bake bread, on a proper range.", LAUGHING),
    thing("The chef gives you a pot of flour and a bucket of water.", Item.flour, Item.water),
    chef("Mix the two into dough: click on the flour, and then on the water."),
  ],
  "tut6_chef@34": [thing("You mix the flour and the water into bread dough.", Item.dough), chef("Very good! Now use the dough on the range.", HAPPY)],
  "tut6_chef@36": [thing("You bake some bread.", Item.bread), chef("Let me see it! Come here.")],
  "tut6_chef@36.2": [
    chef("Golden on the outside and soft on the inside. I could not have done it better. Well, a little.", HAPPY),
    chef("Food gives you life points back when you are hurt, so always have some with you."),
    chef("Leave by the back door. The quest guide lives in the house up the path."),
  ],
  "tut6_quest@40": [quests("Hello! People everywhere need help, and helping them is called a quest. This list has all of them.")],
  "tut6_quest@43": [
    quests("One of them you have begun already, without knowing it: your time on this island.", HAPPY),
    quests("Click on it in the list, and your journal tells you how it is going."),
  ],
  "tut6_quest@44": [
    quests("Whenever you don't know how to go on, look into the journal. What you have done is crossed out.", HAPPY),
    quests("Now climb down into the cave behind this house. A miner is waiting for you there."),
  ],
  "tut6_mining@48": [
    mining("Mind your head! And who are you?"),
    me("My name is {name}.", HAPPY),
    mining("Good to meet you, {name}. I teach mining and smithing down here.", HAPPY),
    mining("Metal comes out of these rocks. We are going to make a dagger from it, from the beginning."),
    mining("For bronze you need two kinds of ore: tin and copper. Two of each will be enough."),
    thing("He gives you a pickaxe, for your tool belt.", Item.pickaxe),
    mining("Mine two tin ore first and then two copper ore. When a rock glows, click on it: it goes faster there."),
  ],
  "text@50": [thing("You have enough tin ore.", Item.tin)],
  "text@50.2": [thing("You have enough copper ore.", Item.copper), me("That should be all. I'll go back to the miner.", HAPPY)],
  "tut6_mining@50": [
    me("I have the tin and the copper.", HAPPY),
    mining("You have strong arms! Then let's melt them together.", HAPPY),
    mining("One of each makes a bar of bronze, and a dagger needs two bars."),
    mining("Click on the furnace and smelt both of them."),
  ],
  "tut6_mining@56": [
    thing("You have two bronze bars.", Item.bar),
    mining("Those are good bars. Now we give them a shape."),
    mining("On an anvil you hammer hot metal. It cools down while you work, and cold metal needs more blows."),
    mining("When it gets too cold, click on the forge to heat it, and then on the anvil to go on."),
    thing("He gives you a hammer, for your tool belt.", Item.hammer),
    mining("Click on the anvil and make a dagger."),
  ],
  "tut6_mining@58": [
    thing("You have made a bronze dagger.", Item.dagger),
    mining("Your first blade! Click on it in your backpack to hold it. Behind the gate someone shows you what it is for.", HAPPY),
  ],
  "tut6_combat@64": [
    combat("So you are next. I teach fighting, and I have plenty of rats to practise on.", NEUTRAL),
    combat("This window shows what you wear. Is the dagger in your hand? Then click on a giant rat to attack it."),
  ],
  "tut6_combat@68": [combat("Not bad! Come over here.")],
  "tut6_combat@68.2": [
    me("That is one rat less.", HAPPY),
    combat("It is. But you had to stand next to it, and it has teeth."),
    combat("A bow hits from far away. Magic does too, and each way to fight is strong against one and weak against another."),
    thing("He gives you a shortbow and some arrows.", Item.arrows, Item.bow),
  ],
  "tut6_combat@69": [combat("Now shoot one of the rats, and stay where you are.", NEUTRAL)],
  "tut6_combat@69.2": [
    combat("Now shoot one of the rats, and stay where you are.", NEUTRAL),
    combat("A clean shot. You are ready for what is up there. Climb the ladder, and good luck!"),
  ],
  "tut6_finance@72": [
    me("What is this place?"),
    finance("A bank! There is one in nearly every town, and I look after this one.", HAPPY),
    finance("You can't carry everything with you. What you give to a bank is safe, and you get it back at any other bank."),
    finance("You are paid for a lot of what you do. Coins go into your money pouch, and shops take them from there."),
    finance("You can also trade with other players. Look twice at what they offer before you agree."),
    finance("I have put a few coins into your account. Click on the bank booth to see them."),
  ],
  "tut6_finance@76": [finance("That was all about money. Go through the door, to the chapel.")],
  "tut6_prayer@78": [
    me("Hello, I am {name}."),
    prayer("Be welcome, {name}. Here you learn about prayer, which helps you when you fight.", HAPPY),
  ],
  "tut6_prayer@83": [
    prayer("Each prayer uses up prayer points for as long as it is on. When they are gone, it stops."),
    prayer("At an altar you get them back. Try it at this one.", HAPPY),
  ],
  "tut6_prayer@88": [
    prayer("You can feel it, can't you? Burying bones makes your prayer stronger, so don't leave them lying."),
    prayer("Go out by the door. The last of us waits for you by the chickens."),
  ],
  "group_ironman_tutor_tutorial@92": [ironman("Hello, {name}. Some like it harder. If you do, we should talk.", HAPPY), MODES_OR_NOT],
  "group_ironman_tutor_tutorial@92.2": [
    ironman("Hello, {name}. Some like it harder. If you do, we should talk.", HAPPY), MODES_OR_NOT,
    WHICH_MODE, ironman("The standard game has no special rules. You may trade with others and take what they give you.", HAPPY),
    WHICH_MODE, ironman("An ironman stands alone: no trading, and no help from others. All that you have, you found or made yourself.", HAPPY),
    WHICH_MODE, ironman("A hardcore ironman has the rules of an ironman, and must not die.", HAPPY), ironman("Who does die goes on as a normal ironman."),
    WHICH_MODE, ironman("A group of ironmen helps each other, and nobody else.", HAPPY),
    WHICH_MODE, MODES_OR_NOT,
  ],
  "tut6_magic@92": [
    magic("There you are! I teach magic, and I am nearly finished with my notes.", HAPPY),
    magic("This book has your spells and abilities."),
    magic("A spell is paid for with runes. Each kind of spell needs other ones, and some need a lot."),
    magic("With a staff in your hand your spells hit better."),
    magic("Take this staff and these air runes. Hold the staff, and then choose Air Strike in the book with a right-click, so that you always cast it."),
    thing("He gives you a staff and some air runes.", Item.airRune, Item.staff),
  ],
  "tut6_magic@96": [
    magic("Now right-click Air Strike in the book and choose to cast it by itself."),
    magic("All is ready. Attack one of the chickens. They come back, so don't feel bad about it.", HAPPY),
  ],
  "tut6_magic@97": [magic("A direct hit! And now...", HAPPY), magic("Wait. Do you hear that?", ASKING)],
  "tut6_magic@97.2": [magic("It is gone! Come to me, quickly.", SCARED)],
  "tut6_magic@97.3": [
    me("That was a dragon!", SCARED),
    magic("And a big one. In all my years here not one of them has come so near to the island.", SHOCKED),
    me("What did it want here?", CONFUSED),
    magic("Nobody knows. I would ask it, but I like my beard the way it is. Let that be a riddle for another day.", LAUGHING),
    me("Then what do I do now?"),
    magic("You leave! You know all that we can teach you, and the world is large.", HAPPY),
    magic("The lodestones bring you to the towns that you have been to. You can use the one at Lumbridge already."),
    magic("Click on the button for it beside the map, and choose Lumbridge. Farewell!"),
  ],
  "gielinor_guide@98": [adventure("Over here, {name}!", HAPPY)],
  "gielinor_guide@98.2": [
    adventure("Welcome to Lumbridge. From here you can go wherever you like.", NEUTRAL),
    adventure("If you would rather be told what there is to do, I have a book for you. It has a path for each thing one can learn.", HAPPY),
    adventure("Open it, and choose the path that you like best.", HAPPY),
  ],
};

const sent = (step: number, id: number, ...lines: string[]): SentText[] => lines.map((text) => ({ step, id, text }));
/** Only the ones that are used; those before them in a step are there to count. */
const MESSAGES = [
  ...sent(36, 0, "The bread comes out of the oven, warm and crisp."),
  ...sent(44, 0, "You are in the middle of this quest already."),
  ...sent(50, 0, "", "You get some tin ore out of the rock.", "You get some copper ore out of the rock."),
  ...sent(85, 0, "You kneel down at the altar.", "Your prayer points are full again."),
  ...sent(98, 0, "", "", "", "You now follow the path of The Blood Pact."),
];
const JOURNAL = 1500, FIRST_LINE = 25, LINES = [
  "I am on an island where newcomers learn how to live in", "Gielinor. Each of the tutors teaches me one thing, and an", "arrow shows me who is next.", " ",
  "When I have been to all of them, I can leave for Lumbridge.",
];

export const OWN_TEXTS: TextFile = {
  conversations: Object.entries(CONVERSATIONS).map(([key, pages]) => ({ key, pages })),
  messages: MESSAGES,
  interfaceTexts: LINES.flatMap((line, i) => sent(44, JOURNAL * 65536 + FIRST_LINE + i, line)),
  scriptTexts: [],
  ticks: [{ server: [{ type: "say", text: "Dragon!" }, { type: "varcs", texts: [{ id: 2554, value: "What the tutors taught you" }] }] }],
};
