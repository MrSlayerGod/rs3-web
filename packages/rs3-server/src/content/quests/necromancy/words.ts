import type { Mood } from "../../../dialogue.ts";
import type { SCENES } from "./shots.ts";

// What is said in "Necromancy!", in our own words. Who speaks, in which mood and order, and at which page the camera cuts, is
// CAPTURE_VERIFIED (R13, T838 to T2168).

export type Voice = "you" | "seatedDeath" | "death" | "rasial" | "lupe" | "sostratus" | "malignius" | "ted" | /** nobody: a box with a text */ "box";
/** `shot`: the camera cuts to it as the page opens. NAME is the player's. */
export type Line = readonly [who: Voice, text: string, mood?: Mood, shot?: keyof typeof SCENES];

/** What the spirits call the living, where the name would be. */
export const NAME = "{name}";

// --- at the portal

export const PORTAL_NEW: Line[] = [["you", "Has there always been a portal standing here?", "confused"]];
export const PORTAL_ENTER: Line[] = [["you", "In I go, then... Hang on. Something is on its way out!", "asking"]];
export const SWORD_SPEAKS: Line[] = [
  ["you", "That is a sword. Hovering in the air. Good day to you, sword!", "confused"],
  ["box", "There is no answer."],
  ["you", "Have you lost whoever used to swing you? Do you need a hand?", "asking"],
  ["rasial", "This one will do.", "neutral"],
  ["box", "The blade jerks up and begins to cut through the air!"],
  ["you", "Easy now, I only meant to he-", "worried"],
];
export const OFFICE_WORDS: Line[] = [
  ["seatedDeath", "I see most ends coming from far away. Yours I did not see at all. How did that happen?", "asking"],
  ["you", "There is a new portal near Draynor, shining all white.", "neutral"],
  ["you", "I had a look at it, and out flew a sword and cut me down!", "surprised"],
  ["seatedDeath", "White light, you say...", "asking"],
  ["seatedDeath", "And that sword. Describe it.", "asking"],
  ["you", "The metal was black as coal, and there was writing all along the blade that burned green.", "neutral"],
  ["you", "It was no script that I know.", "neutral"],
  ["seatedDeath", "Hm.", "neutral"],
  ["seatedDeath", "It is the old word for anguish.", "neutral"],
  ["seatedDeath", "So he is back.", "neutral"],
  ["you", "Who is back?", "asking"],
  ["seatedDeath", "He has picked you out, and that leaves us little time. You will hear the rest once we are there.", "neutral"],
  ["you", "Once we are where?", "asking"],
  ["seatedDeath", "In the Underworld. The dead have lives there too.", "neutral"],
];

// --- the meeting at the ritual site

export const RASIAL: Line[] = [
  ["rasial", "There you are, and so soon. I like that.", "happy", "site"],
  ["you", "Nobody has ever had to wait for me!"],
  ["death", "Rasial! What is this?", "neutral", "death"],
  ["rasial", "I have no more use for this place, apprentice. Take it. It is yours.", "neutral", "site"],
  ["you", "Apprentice? Explain yourself!", "stern"],
  ["death", "The streets of my city are empty. What became of the spirits?", "neutral", "death"],
  ["rasial", "I have outgrown the Underworld, old friend.", "neutral", "rasial"],
  ["rasial", "Your spirits lived for their small pleasures here, and grew a little paler every year until nothing was left.", "neutral", "fromEast"],
  ["rasial", "With me they have a goal again. They are to be my soldiers, and I shall lead them against the living.", "neutral"],
  ["rasial", "Whoever falls will join their ranks. In the end there will be more of the dead than of the living.", "neutral"],
  ["rasial", "And then your office can close its doors, for nobody will die any more.", "neutral"],
  ["death", "They would be slaves, and they would suffer until the end of time!", "neutral"],
  ["rasial", "They would never be afraid again. Is that not kind of me?", "neutral"],
  ["death", "You will not get that far!", "neutral"],
  ["rasial", "Who would hold me back? It takes a necromancer who has learned the craft.", "neutral"],
  ["death", "That is true...", "grieving"],
  ["rasial", "And so we come to the reason for this little gathering...", "neutral", "rasial"],
  ["you", "You are all staring at me. What is it?", "asking", "site"],
  ["rasial", "...the one who will learn from me.", "neutral"],
  ["you", "Nobody asked me whether I want to!", "surprised"],
  ["rasial", "You are my choice, and that settles it. Death will teach you the first steps, whether he likes it or not.", "neutral", "rasial"],
  ["rasial", "I shall be up there, in my citadel. A war needs a good deal of preparation.", "neutral"],
  ["rasial", "Visit me when you have grown. If you can strike me down, do.", "neutral"],
  ["rasial", "Only don't take too long over it. This world has not much sand left in its glass.", "neutral"],
];
export const WHO_WAS_HE: Line[] = [
  ["you", "Who on Gielinor was that?", "asking", "fromNorth"],
  ["death", "That was Rasial. Before him there were no necromancers.", "neutral"],
  ["you", "None at all?", "asking"],
  ["death", "None in this world. He and I have known one another for longer than most kingdoms lasted.", "neutral"],
  ["you", "You would think that somebody had told me about him.", "neutral"],
  ["death", "He stays down here, as a rule. That he wants a war with the living is something new.", "neutral"],
  ["death", "When he wants something done above, he has others do it. He likes to call them apprentices.", "neutral"],
  ["you", "Apprentice is what he called me!", "surprised"],
  ["death", "So he did. He put his mark on you when his sword Angurvadal killed you.", "neutral"],
  ["you", "And yet he wants me to come and beat him?", "confused"],
  ["death", "That is how he teaches. You can only stop him with necromancy, so you will have to learn it.", "neutral"],
  ["you", "I should become a necromancer? Aren't those the bad ones?", "shocked"],
  ["death", "Hm.", "neutral"],
  ["death", "Nothing that I have to look after disgusts me like this does. The dead have earned their peace, and it makes servants of them.", "neutral"],
  ["death", "But if he wins, it will be far worse. Between two wrongs I choose the smaller.", "neutral"],
  ["you", "Then I'll look for a third way. I'm not going to do as he does.", "neutral"],
  ["death", "Which way would that be?", "neutral"],
  ["you", "Let me see. A necromancer draws power from the spirits of the dead?", "asking"],
  ["death", "That is so.", "neutral"],
  ["you", "And makes them work, whether they want to or not?", "asking"],
  ["death", "That is so.", "neutral"],
  ["you", "Has anybody tried saying please?", "neutral"],
  ["death", "Saying...", "neutral"],
  ["death", "No, that is not how...", "neutral"],
  ["death", "In all these ages, not one of them has had that idea.", "neutral"],
  ["you", "Then I'll be the first!", "happy"],
];
export const NEWCOMERS: Line[] = [
  ["lupe", "H-hello? Has he left? May we c-come out? My knees are knocking, and I have b-been nothing but knees for years!", "neutral", "newcomers"],
  ["lupe", "Wait, I know that scythe! You are Death! What luck! I'm Lupe. And my friend over there...", "neutral"],
  ["sostratus", "Sostratus, centurion of the Third Legion! You can torture me, necromancers, I won't tell you more than that!", "neutral"],
  ["lupe", "Sos, dear, look again. It's Death himself, and he is on our side.", "neutral"],
  ["sostratus", "Ah. So it is. Centurion Sostratus, reporting for duty!", "neutral"],
];
export const LEFT_BEHIND: Line[] = [
  ["death", "You can come closer. He is not here any more.", "neutral", "gathered"],
  ["you", "Do you two live here? Where is everybody else?", "asking"],
  ["lupe", "There are just a few of us. Rasial carried off all the others!", "neutral"],
  ["sostratus", "There is hardly a soul left in the Well.", "neutral"],
  ["lupe", "He stood here and chanted, and they flew into that lantern of his, every one!", "neutral"],
  ["death", "He held a communion. He must have a vessel of his own now, and that is where he brought them.", "neutral"],
  ["you", "Could I do the same, and call them back?", "asking"],
  ["death", "Not those he has. They are behind the walls of his citadel, and you would not get past the gate.", "neutral"],
  ["death", "But souls without a home are everywhere, and this city was built for them. A communion can show them the way to Um.", "neutral"],
  ["you", "And what good does that do us?", "asking"],
  ["death", "You said it yourself: the dead are what makes a necromancer strong. With every soul that finds a home here, you can do more.", "neutral"],
  ["sostratus", "Hold on! This one is a necromancer as well?", "neutral"],
  ["you", "A friendly one. Nobody has to do anything for me unless they like the idea."],
  ["lupe", "So you would... ask us? Nicely? Maybe bring flowers?", "neutral"],
  ["you", "That is just what I have in mind!"],
  ["sostratus", "And if a soldier says no?", "neutral"],
  ["you", "Then no it is. Or it wouldn't be asking."],
  ["lupe", "You know what? Count me in.", "neutral"],
  ["sostratus", "I'll keep an eye on you. But where Lupe goes, I go too.", "neutral"],
  ["death", "Grow strong enough, and you can beat Rasial, free those he took and spare the world his war.", "neutral"],
];
export const A_TUTOR: Line[] = [["death", "The Underworld I can show you, but not the craft. For that we need somebody who lives by it. One moment.", "neutral", "gathered"]];
export const MALIGNIUS_WAKES: Line[] = [["malignius", "Who dares? What is this place?", "angry", "gathered"]];
export const MALIGNIUS_NAMED: Line[] = [["death", "Malignius Mortifer.", "neutral"]];
export const MALIGNIUS_SEES: Line[] = [["malignius", "Oh dear.", "neutral"]];
export const MALIGNIUS_PANICS: Line[] = [
  ["malignius", "Not now!", "shocked"],
  ["malignius", "Look at me, I'm in my best years! My work isn't half done! I'll be good from now on, I'll even feed the cat!", "grieving"],
  ["malignius", "Shall I be beaten by those mushrooms in the end? Never!", "shocked"],
  ["death", "I am not here for you today. More is the pity.", "neutral"],
  ["malignius", "Zamorak be praised! Then what do you want of me?"],
  ["death", `This is ${NAME}. You are going to teach necromancy.`, "neutral"],
  ["you", "Nice to meet you!", "happy"],
  ["malignius", "Fascinating. And what would I get out of that?", "neutral"],
  ["death", "Mind your tongue, or...", "neutral"],
  ["you", "Please, both of you! We said that we would ask. Is there nothing that he would like to have?", "neutral"],
  ["death", "He will not live for ever. Not that one.", "neutral"],
  ["you", "He could have a look around. A necromancer in a city of the dead: there must be plenty to discover.", "neutral"],
];
export const MALIGNIUS_MARVELS: Line[] = [
  ["malignius", "A city of... Can it be? Um? I have heard spirits whisper about it, and never believed them!", "surprised"],
  ["death", "As long as you teach, you may stay, and not one grain will run through your hourglass.", "neutral"],
  ["malignius", "All those books that nobody has read for an age!"],
  ["you", "One more thing: no spirit is forced to anything.", "neutral"],
  ["malignius", "No force? What is left of necromancy without it?", "confused"],
  ["you", "A polite question. They can say yes or no."],
  ["malignius", "I have been at this all my life, and that is the silliest idea yet. Make it as hard for yourself as you like.", "sly"],
  ["malignius", "I'll do it. Where would you like to begin?", "neutral"],
  ["you", "They tell me that I need to hold a communion. Have you ever done one?", "neutral"],
  ["malignius", "Calling a lost soul and showing it the way here? I could do that in my sleep. To work!", "neutral"],
];

// --- the ritual

export const SITE_FIRST: Line[] = [
  ["you", "How do I begin?", "asking"],
  ["malignius", "With the right place. And would you look at that, this floor has everything. I could swear that somebody worked here lately.", "neutral"],
  ["sostratus", "Somebody did! The scoundrel who stole our people!", "neutral"],
  ["malignius", "Oh. Him.", "neutral"],
];
export const SITE_SIZES: Line[] = [
  ["malignius", "No two sites are alike. The better you get, the bigger are the rituals that you can hold.", "neutral"],
  ["malignius", "You have never done this, so we'll make do with the simplest communion there is.", "neutral"],
];
export const SWEEP: Line[] = [["malignius", "But look at this dust! Sweep it off, all of it, before we go on.", "neutral"]];
export const SWEPT: Line[] = [["malignius", "Hatchoo! Ah, now one can see the floor. Pay attention, I'm only saying this once.", "neutral"]];
/** These can't be clicked away at once. */
export const EXPLAINS = {
  pedestal: "What ritual it will be depends on the focus. That goes on the pedestal in the middle.",
  glyph: "All around it there is room for the glyphs. Every ritual has its own, so you have to know which ones it asks for.",
  light: "Have it your way. The candles can go on those tiles with five corners.",
} as const;
export const WHAT_FOCUS: Line[] = [
  ["you", "And what would a focus be?", "asking"],
  ["malignius", "Some object that suits what you are after, and the ritual uses it up. If you want to speak with the dead, take bones.", "neutral"],
];
export const CANDLES: Line[] = [
  ["lupe", "It's a bit bare, isn't it? I know what is missing!", "neutral"],
  ["you", "Tell me?", "asking"],
  ["lupe", "Candlelight! Nothing makes a place so cosy. They do it in Ardougne all the time.", "happy"],
  ["malignius", "Cosy! Glyphs are all that it takes. Forget the candles.", "neutral"],
  ["lupe", "With just glyphs you'll catch somebody, sure. But I thought that we were inviting them.", "grieving"],
  ["you", "We are.", "happy"],
  ["lupe", "See? And you always put a light out for your guests! I've got plenty with me.", "neutral"],
  ["you", "You heard her. Candles!", "neutral"],
];
export const CANDLES_AGREED: Line[] = [["lupe", "Dinner by candlelight, with the dead! How lovely!", "happy"], ["malignius", "What have I got myself into?", "sad"]];
export const BONES_FIRST: Line[] = [
  ["you", "Let me go through it once more. Something on the pedestal, candles around it, and the glyphs on the floor?", "neutral"],
  ["malignius", "And the words that go with it. But first things first.", "neutral"],
  ["malignius", "The focus of a communion is a bone or two. As it happens, I have some on me. Here.", "neutral"],
  ["you", "Do you always go about with bones in your pocket?", "asking"],
  ["malignius", "In my profession? You should ask those who don't.", "neutral"],
];
export const SUPPLIES = { bones: "Malignius hands you some grubby bones.", candles: "Lupe hands you a few candles.", ink: "Lupe hands you a few pots of ink." } as const;
export const PLACE_BONES: Line[] = [["malignius", "Now lay them on the pedestal.", "neutral"]];
export const PLACE_LIGHTS: Line[] = [["malignius", "Right. And now, if there is no way around it... the candles.", "neutral"]];
export const INK: Line[] = [
  ["malignius", "That leaves the glyphs. They have to be drawn in a special ink, and where in this ruin we are to find that...", "neutral"],
  ["lupe", "In my shop! The shelf right below the candles.", "neutral"],
  ["you", "What would we do without you?"],
  ["lupe", "I can see that I'll have to order more of everything.", "neutral"],
];
export const DRAW: Line[] = [
  ["malignius", "If I may go on: now you draw what the ritual asks for.", "neutral"],
  ["malignius", "Which of them you put where makes no difference. What counts is that there are enough, and of the right sort.", "neutral"],
  ["you", "Right ones, and enough of them. I can do that.", "neutral"],
];
export const WORN_OUT: Line[] = [
  ["malignius", "None of this lasts for ever. Each ritual wears down the glyphs and burns down the candles, and some day you have to renew them.", "neutral"],
  ["malignius", "You can see it there: that one is used up. It must be from the last time that this place was used.", "neutral"],
  ["malignius", "Go over the lines again. It takes as much ink as a new one would.", "neutral"],
];
export const ALL_READY: Line[] = [
  ["you", "Have I forgotten anything?", "asking"],
  ["malignius", "Nothing that I could point at, at least.", "neutral"],
  ["lupe", "It's beautiful, with all those little flames!", "neutral"],
  ["you", "Then let's see whether anybody comes."],
];
export const PERFORM: Line[] = [["malignius", "You see that platform with the skull? You stand on that, and then you begin.", "neutral"]];
/** For who has nothing left to do it with. */
export const ONCE_MORE: Line[] = [["malignius", "Stopping in the middle! Everything that lay there is gone. Here, take this and try again.", "neutral"]];
/** Out of turn: the player keeps to what they were told. */
export const NOT_NOW: Line[] = [["you", "I'd better leave that alone until it's time for it.", "neutral"]];
export const DRAW_FIRST: Line[] = [["you", "First I should draw the glyphs that are still missing.", "neutral"]];
export const NO_ROOM: Line[] = [["you", "My backpack is too full to take anything. I should make some room first.", "neutral"]];

/** What is told in the chat window and over the screen once a task is done. */
export const DONE: Record<number, string> = { 1: "All done: the dust is gone.", 4: "All done: the focus is in its place.", 5: "All done: the candles are burning.", 7: "All done: the glyphs are drawn.", 8: "All done: the old glyph is as good as new." };

// --- the spirit, and the Well of Souls

export const IT_WORKED: Line[] = [
  ["malignius", "It worked. The first time! Do you know how long I needed for that?", "neutral", "afterRitual"],
  ["malignius", "Only, I don't see anybody. Who have you called, and where is it?", "neutral"],
  ["lupe", "It'll be in the Well of Souls, that giant bowl at the end. All of us live there.", "neutral"],
  ["you", "You live in a bowl? But you are standing in front of me.", "neutral"],
  ["lupe", "Don't ask me how it works. They say it is a vessel. Nothing can harm us in there, and we can walk about the city all the same.", "neutral"],
  ["malignius", "A vessel, and of that size! Do you understand what one can do with it? More rituals, quickly!", "surprised"],
];
export const TED_GREETS: Line[] = [["ted", "Heya, folks!", "happy"]];
export const TED_MEETS: Line[] = [
  ["lupe", "Ted! It's you! I was sure that he had got you as well!", "happy", "atWell"],
  ["ted", "He missed. I fell off the edge, right into the lake, and there I sat. Cold down there, I tell you.", "neutral"],
  ["ted", "And then somebody was calling. One of you lot?", "neutral"],
  ["you", "That was me, with my first communion."],
  ["ted", "Much obliged!", "neutral"],
  ["ted", "I have to say, yours was nothing like the one before.", "neutral"],
  ["ted", "With that green fellow it was a hook in the ribs. With you it was as if somebody had opened a door and lit a lamp.", "neutral"],
  ["lupe", "A candle! What did I say? Ted, you'll never believe what our guest is up to.", "happy"],
  ["ted", "Let me hear it?", "asking"],
  ["lupe", "Learning necromancy, the whole of it, and asking every spirit first!", "happy"],
  ["ted", "Well, I never.", "neutral"],
  ["you", "The green fellow is Rasial, and somebody has to stop him. Will you help me?", "neutral"],
  ["ted", "For him I have no love left. I'm with you, and I know a few more who will be.", "neutral"],
  ["you", "That's good to hear. Ted is your name, then?", "asking"],
  ["ted", "Theodora, on my gravestone. But that always makes me think of my mother, and she is even longer dead than I am. Ted will do.", "neutral"],
  ["you", "Then Ted it shall be.", "neutral"],
  ["ted", "Come here, I'll explain the Well to you. Have a peek into it.", "neutral"],
];
export const LOOK: Line[] = [["ted", "Don't be shy, have a peek into the Well.", "neutral"]];
export const WELL_CAN_WAIT: Line[] = [["you", "One thing at a time. The Well can wait.", "neutral"]];
export const SOULS_AND_FIGHTS: Line[] = [
  ["ted", "There are enough of us in there by now to give you something. But it wants to see first that you can handle it, and for that it counts talent points.", "neutral"],
  ["malignius", "Every communion brings more souls into the vessel, and the fuller it is, the more it can do for you.", "neutral"],
  ["malignius", "But power is of no use to people who can't aim it. That you only learn in a fight.", "neutral"],
  ["box", "A talent takes two things: souls in the Well, which communion rituals bring, and talent points, which come with Necromancy experience from combat."],
  ["malignius", "For a fight you want a siphon, as we say. Is there one in that shop of yours, bones?", "neutral"],
  ["lupe", "I'm afraid not. I do ink, and I do candles.", "grieving"],
  ["sostratus", "Here is one. It has seen battles. Don't cut yourself.", "neutral"],
];
export const GUARD_GIVEN = "Sostratus hands you a death guard.";
export const ABOUT_GUARD: Line[] = [
  ["malignius", "Look at that, a death guard! And in good order.", "happy"],
  ["malignius", "It gathers the power of the dead and throws it at whoever you point it at. And it keeps your own fingers out of the way.", "neutral"],
];
export const TEST_IT: Line[] = [["malignius", "Let's see what you can do with it.", "neutral", "atWell"]];
export const THERE_ARE_TROLLS = "I know just the ones for that: the ghost trolls! Those two are always up for a fight.";
export const ATTACK: Line[] = [["malignius", "Take that death guard in your hand and go at them!", "neutral"]];
export const WELL_FOUGHT: Line[] = [["malignius", "There! That is what I call necromancy!", "happy"]];
export const TED_PROUD: Line[] = [["ted", "You showed them!", "neutral"], ["box", "You have a talent point now."]];
export const LOOK_AGAIN: Line[] = [["ted", "With that in your pocket, go and see what the Well has for you.", "neutral"]];
export const LEARNED: Line[] = [
  ["ted", "Any luck?", "asking"],
  ["you", "I think that I can call a dead warrior now, who fights at my side.", "neutral"],
  ["ted", "Now that is something!", "happy"],
  ["malignius", "To call anybody you need a conduit: a thing that ties you to the vessel, however far off you are.", "neutral"],
  ["malignius", "You, the soldier. Would you happen to...", "asking"],
  ["sostratus", "Catch.", "neutral"],
  ["you", "You are very kind!"],
];
export const LANTERN_GIVEN = "Sostratus hands you a skull lantern.";
export const ABOUT_LANTERN: Line[] = [
  ["malignius", "With that lantern your servants hear you.", "neutral"],
  ["lupe", "Servants? I beg your pardon!", "shocked"],
  ["malignius", "Ahem. Companions?", "neutral"],
  ["you", "They are spirits. Can't we call them that?", "asking"],
  ["lupe", "I'd like that.", "happy"],
  ["ted", "Say something into it!", "neutral"],
  ["you", "Into the lantern?", "asking"],
  ["ted", "Sure!", "neutral"],
  ["you", "Is anybody theeeere?", "neutral"],
  ["ted", "Doesn't work. You should ask for your money back.", "neutral"],
  ["malignius", "It works perfectly well. It is a piece of magic, not an ear trumpet!", "neutral"],
  ["death", "That was a good beginning. Come over here, all of you. There is something left to say.", "neutral"],
];
export const FAREWELL: Line[] = [
  ["malignius", "One thing more about your warrior. Calling a spirit takes ectoplasm.", "neutral", "afterRitual"],
  ["malignius", "You needn't go and look for it. Whenever you perform a ritual, there is a little left over.", "neutral"],
];
export const ECTOPLASM_GIVEN = "Malignius has a jar of ectoplasm for you.";
export const FAREWELL_TALK: Line[] = [
  ["you", "Will I really call that warrior so often?", "asking"],
  ["malignius", "All the time, if you have any sense. On your own you won't hit half as hard.", "neutral"],
  ["you", "Then I shouldn't run out of the stuff.", "neutral"],
  ["lupe", "That's the one thing I don't have. Everything else for a ritual is at Soul Supplies, from candles to necroplasm!", "neutral"],
  ["you", "But you just said that you don't have any?", "asking"],
  ["lupe", "Ectoplasm I don't have. Necroplasm I do! One is nothing like the other. Or only a bit. Well, quite a bit, really.", "neutral"],
  ["you", "And how do I tell them apart?", "asking"],
  ["lupe", "One is for calling spirits, the other for drawing glyphs.", "neutral"],
  ["you", "I'll write that down.", "neutral"],
  ["lupe", "Drop in when you have a moment. I may find a few things that I can give away.", "neutral"],
  ["sostratus", "And then come to my shop. You can't go to war dressed like that, and I have robes to spare.", "neutral"],
  ["you", "Robes for necromancers? You can't stand necromancers!", "asking"],
  ["sostratus", "Quite right. Where do you think I got them from?", "neutral"],
  ["death", "My desk is waiting, and so are many others. I have to leave you to it.", "neutral"],
  ["you", "Go ahead. Rasial will be no trouble.", "neutral"],
  ["death", "One day, perhaps. Today he would brush you aside.", "neutral"],
  ["death", "So call the lost souls here, one communion after the other, until the Well is full again.", "neutral"],
  ["death", "And fight. What lies in the Well opens only to those who have proved themselves.", "neutral"],
  ["malignius", "If there is something that you don't understand, you'll find me here.", "neutral"],
  ["ted", "And me over by the Well. Somebody has to say hello to the new ones and tell them about you!", "neutral"],
  ["box", "Malignius Mortifer and Ted stay in the city. Talk to them if you want to hear something again."],
  ["you", "Good!", "neutral"],
  ["death", "The portal at Draynor will bring you here whenever you like.", "neutral"],
  ["you", "And when Rasial makes his move?", "asking"],
  ["death", "He has made it, and it is your turn now. He can wait for a very long time.", "neutral"],
  ["you", "You two go back a long way. There's something that you're not telling me, isn't there?", "neutral"],
  ["death", "There is. Ask me again when you know more of the craft than you do today.", "neutral"],
  ["you", "I will.", "neutral"],
  ["death", `Then farewell for now, ${NAME}.`, "neutral"],
];
/** Told in the chat as the city fills. */
export const VISITOR = "Icthlarin now waits beside the portal to the Overworld. He has work for those who want to get to know the City of Um.";
export const SITE_IS_FULL = "The portal flickers and lets nobody through: too many are on a journey of their own right now. Try again in a while.";

// --- who is talked to in between [I]

/** What somebody says who has nothing to do with what comes next. */
export const IN_BETWEEN: Partial<Record<Voice, Line>> = {
  death: ["death", "Listen to Malignius. I do not say that often.", "neutral"],
  lupe: ["lupe", "You're doing fine! Better than the last one, and he had centuries to practise.", "happy"],
  sostratus: ["sostratus", "Eyes to the front. I'll keep watch.", "neutral"],
  ted: ["ted", "Take your time. I've got plenty of it.", "happy"],
};
/** For who has finished the quest and wants to hear it again. */
export const AGAIN: Record<"malignius" | "ted", { asks: string; answer: Line[] }[]> = {
  malignius: [
    { asks: "How does a ritual go?", answer: [
      ["malignius", "Sweep the floor, lay a focus on the pedestal, set out the lights, draw the glyphs. Then stand on the platform and begin.", "neutral"],
      ["malignius", "Don't walk off in the middle of it, or the focus is lost. And look after your glyphs and candles: they wear down.", "neutral"],
    ] },
    { asks: "How do I fight with necromancy?", answer: [["malignius", "A siphon in one hand, such as your death guard, and a conduit in the other, such as your lantern. The rest is practice.", "neutral"]] },
    { asks: "What do I need ectoplasm for?", answer: [["malignius", "For every spirit that you call to your side. Rituals leave some of it behind.", "neutral"]] },
  ],
  ted: [
    { asks: "What is the Well of Souls?", answer: [["ted", "Home! It's a vessel, as they say. The more of us are in there, the more it can give you.", "happy"]] },
    { asks: "How do I get talents?", answer: [["ted", "You need souls in the Well, and talent points. Communions bring the first, and fighting with necromancy the second. Then have a look inside.", "neutral"]] },
  ],
};
