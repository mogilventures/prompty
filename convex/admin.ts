import { mutation, internalMutation, type DatabaseWriter } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export type QuestionCardCategory =
  | "funny"
  | "creative"
  | "absurd"
  | "work_safe"
  | "action"
  | "object";

export interface QuestionCardSeed {
  readonly text: string;
  readonly category: QuestionCardCategory;
  readonly difficulty: 1 | 2 | 3;
}

export const funnyArtifactCards: ReadonlyArray<QuestionCardSeed> = [
  { text: "Ring doorbell footage at 3:14 AM showing", category: "funny", difficulty: 1 },
  { text: "A Zillow listing photo that explains why the house is $12,000:", category: "funny", difficulty: 1 },
  { text: "A 1994 Sears family portrait ruined by", category: "funny", difficulty: 1 },
  { text: "A WikiHow diagram titled 'How to politely handle'", category: "funny", difficulty: 1 },
  { text: "A Craigslist 'Free Curb Alert' photo of", category: "funny", difficulty: 2 },
  { text: "A police composite sketch of the suspect who", category: "funny", difficulty: 2 },
];

export const retiredFunnyCardTexts: ReadonlyArray<string> = [
  "Show what happens when",
  "Illustrate the worst possible",
  "Draw your reaction when",
  "Show a cat trying to",
  "Visualize the most awkward",
  "Draw what would happen if animals could",
];

export const questionCardData: ReadonlyArray<QuestionCardSeed> = [
  ...funnyArtifactCards,
  { text: "Security camera footage of", category: "funny", difficulty: 1 },
  { text: "A dramatic courtroom sketch of", category: "funny", difficulty: 2 },
  { text: "A 1-star Yelp review photo of", category: "funny", difficulty: 1 },
  { text: "An overly serious documentary still about", category: "funny", difficulty: 2 },
  { text: "The exact moment someone regretted", category: "funny", difficulty: 1 },
  { text: "A Victorian oil painting of", category: "funny", difficulty: 2 },
  { text: "Breaking news live coverage of", category: "funny", difficulty: 1 },
  { text: "A suspiciously guilty dog caught", category: "funny", difficulty: 1 },
  { text: "A terribly unhelpful IKEA instruction manual for", category: "funny", difficulty: 2 },
  { text: "A disappointed medieval king reacting to", category: "funny", difficulty: 2 },
  { text: "The world's worst stock photo for", category: "funny", difficulty: 1 },
  { text: "A chaotic family vacation photo ruined by", category: "funny", difficulty: 1 },
  { text: "What your pet actually thinks you do when", category: "funny", difficulty: 2 },
  { text: "A passive-aggressive neighborhood sign warning about", category: "funny", difficulty: 2 },
  { text: "A wedding photographer accidentally capturing", category: "funny", difficulty: 2 },
  { text: "A raccoon confidently pretending to be", category: "funny", difficulty: 1 },
  { text: "A DMV license photo taken right after", category: "funny", difficulty: 2 },
  { text: "The least intimidating sports mascot ever:", category: "funny", difficulty: 1 },
  { text: "A cooking show host losing control over", category: "funny", difficulty: 1 },
  { text: "A dramatic soap opera close-up about", category: "funny", difficulty: 2 },
  { text: "A pigeon with way too much confidence", category: "funny", difficulty: 1 },
  { text: "A terrible tattoo someone got to celebrate", category: "funny", difficulty: 2 },
  { text: "An overly enthusiastic infomercial demonstrating", category: "funny", difficulty: 2 },
  { text: "A wizard who forgot the spell and accidentally summoned", category: "funny", difficulty: 1 },
  { text: "A first date going hilariously wrong because of", category: "funny", difficulty: 2 },
  { text: "A museum plaque trying to explain", category: "funny", difficulty: 3 },
  { text: "A medieval tapestry depicting the legend of", category: "funny", difficulty: 3 },
  { text: "A grandma casually dominating at", category: "funny", difficulty: 1 },
  { text: "A dramatic slow-motion disaster involving", category: "funny", difficulty: 1 },
  { text: "The cover of a suspiciously cheap self-help book called", category: "funny", difficulty: 3 },

  { text: "Draw a superhero who", category: "creative", difficulty: 1 },
  { text: "Design a creature that", category: "creative", difficulty: 1 },
  { text: "Create a robot that", category: "creative", difficulty: 1 },
  { text: "Imagine a world where", category: "creative", difficulty: 2 },
  { text: "Create a villain who", category: "creative", difficulty: 2 },
  { text: "Design an alien civilization that", category: "creative", difficulty: 3 },
  { text: "A Studio Ghibli movie scene featuring", category: "creative", difficulty: 1 },
  { text: "A secret underground city built entirely around", category: "creative", difficulty: 2 },
  { text: "A cozy treehouse cafe run by", category: "creative", difficulty: 1 },
  { text: "A mythical guardian spirit made out of", category: "creative", difficulty: 2 },
  { text: "A neon cyberpunk street market selling", category: "creative", difficulty: 2 },
  { text: "A fantasy tavern where everyone is", category: "creative", difficulty: 1 },
  { text: "An underwater kingdom powered by", category: "creative", difficulty: 2 },
  { text: "A tiny diorama living inside", category: "creative", difficulty: 2 },
  { text: "A stained-glass window celebrating", category: "creative", difficulty: 2 },
  { text: "A floating island paradise famous for", category: "creative", difficulty: 2 },
  { text: "A retro 1980s sci-fi book cover showing", category: "creative", difficulty: 2 },
  { text: "A dreamscape library where the books are", category: "creative", difficulty: 3 },
  { text: "A steampunk airship crewed entirely by", category: "creative", difficulty: 2 },
  { text: "An enchanted bakery specializing in", category: "creative", difficulty: 1 },
  { text: "A futuristic theme park ride based on", category: "creative", difficulty: 2 },
  { text: "A miniature world hidden underneath", category: "creative", difficulty: 2 },
  { text: "A fantasy map of a continent shaped like", category: "creative", difficulty: 3 },
  { text: "A cosmic lighthouse guiding spaceships through", category: "creative", difficulty: 3 },
  { text: "An ancient temple built to worship", category: "creative", difficulty: 2 },
  { text: "A cloud-top train station departing for", category: "creative", difficulty: 2 },
  { text: "A bioluminescent jungle inhabited by", category: "creative", difficulty: 2 },
  { text: "A vintage travel poster advertising a vacation to", category: "creative", difficulty: 1 },
  { text: "A haunted Victorian greenhouse overflowing with", category: "creative", difficulty: 2 },
  { text: "A surreal Salvador Dali painting of", category: "creative", difficulty: 3 },
  { text: "A pocket-sized universe contained inside", category: "creative", difficulty: 3 },
  { text: "A celestial orchestra performing on", category: "creative", difficulty: 3 },
  { text: "A fairy-tale cottage sculpted out of", category: "creative", difficulty: 1 },
  { text: "A pixel-art RPG boss arena featuring", category: "creative", difficulty: 2 },
  { text: "A storybook illustration of a dragon hoarding", category: "creative", difficulty: 1 },
  { text: "An interdimensional thrift store stocked with", category: "creative", difficulty: 2 },

  { text: "A formal black-tie gala exclusively for", category: "absurd", difficulty: 1 },
  { text: "A serious Olympic sport involving", category: "absurd", difficulty: 1 },
  { text: "A historical textbook photo proving that dinosaurs invented", category: "absurd", difficulty: 2 },
  { text: "A tiny frog delivering a TED Talk about", category: "absurd", difficulty: 1 },
  { text: "A dramatic heavy metal album cover starring", category: "absurd", difficulty: 1 },
  { text: "An overly dramatic perfume commercial for a scent called", category: "absurd", difficulty: 2 },
  { text: "A giant crab running for mayor on a platform of", category: "absurd", difficulty: 2 },
  { text: "Aliens attempting to blend in at a suburban barbecue by", category: "absurd", difficulty: 2 },
  { text: "A Renaissance fresco portraying", category: "absurd", difficulty: 2 },
  { text: "A majestic centaur whose lower half is actually", category: "absurd", difficulty: 2 },
  { text: "A high-stakes poker game played between", category: "absurd", difficulty: 1 },
  { text: "A ghost haunting a grocery store aisle dedicated to", category: "absurd", difficulty: 1 },
  { text: "A penguin mafia boss negotiating over", category: "absurd", difficulty: 1 },
  { text: "A dramatic movie trailer freeze-frame of", category: "absurd", difficulty: 2 },
  { text: "A caveman completely baffled after discovering", category: "absurd", difficulty: 1 },
  { text: "A sentient loaf of sourdough bread demanding", category: "absurd", difficulty: 2 },
  { text: "An ancient Egyptian hieroglyph clearly depicting", category: "absurd", difficulty: 2 },
  { text: "A shark awkwardly trying to pass a driving test in", category: "absurd", difficulty: 1 },
  { text: "A royal coronation ceremony where the crown is", category: "absurd", difficulty: 2 },
  { text: "A courtroom jury made up entirely of", category: "absurd", difficulty: 1 },
  { text: "Bigfoot caught on a trail cam peacefully", category: "absurd", difficulty: 1 },
  { text: "A Michelin-star chef solemnly plating", category: "absurd", difficulty: 2 },
  { text: "A tiny hamster piloting a giant mech suit to", category: "absurd", difficulty: 1 },
  { text: "A conspiracy theorist's corkboard connecting", category: "absurd", difficulty: 3 },
  { text: "A dramatic nature documentary about wild", category: "absurd", difficulty: 2 },
  { text: "An astronaut on the Moon unexpectedly finding", category: "absurd", difficulty: 1 },
  { text: "A polite Victorian gentleman dueling over", category: "absurd", difficulty: 2 },
  { text: "A luxury fashion runway model wearing", category: "absurd", difficulty: 2 },
  { text: "A pirate captain furiously protecting a treasure chest full of", category: "absurd", difficulty: 1 },
  { text: "A time traveler who accidentally brought back", category: "absurd", difficulty: 2 },
  { text: "A dramatic chess match where the pieces are", category: "absurd", difficulty: 2 },
  { text: "A medieval knight jousting on top of", category: "absurd", difficulty: 1 },
  { text: "A weather forecast map predicting a 100% chance of", category: "absurd", difficulty: 2 },
  { text: "A bizarre Guinness World Record attempt for", category: "absurd", difficulty: 2 },
  { text: "A gothic vampire awkwardly trying to enjoy", category: "absurd", difficulty: 2 },
  { text: "A dramatic statue erected in the town square honoring", category: "absurd", difficulty: 3 },

  { text: "Your team's dream office perks room featuring", category: "work_safe", difficulty: 1 },
  { text: "A Monday morning coffee mug that has seen", category: "work_safe", difficulty: 1 },
  { text: "What 'this meeting could have been an email' looks like as", category: "work_safe", difficulty: 2 },
  { text: "A heroic mascot for the Friday afternoon deploy:", category: "work_safe", difficulty: 1 },
  { text: "The ultimate work-from-home desk setup designed for", category: "work_safe", difficulty: 1 },
  { text: "An inspirational office poster that accidentally encourages", category: "work_safe", difficulty: 2 },
  { text: "A celebratory team offsite hosted inside", category: "work_safe", difficulty: 1 },
  { text: "What happens in the office kitchen five minutes after", category: "work_safe", difficulty: 1 },
  { text: "A Zoom background that immediately steals the meeting:", category: "work_safe", difficulty: 1 },
  { text: "A trophy awarded to the coworker who", category: "work_safe", difficulty: 1 },
  { text: "Your calendar on a Friday at 4:55 PM represented as", category: "work_safe", difficulty: 2 },
  { text: "An overly dramatic whiteboard diagram explaining", category: "work_safe", difficulty: 2 },
  { text: "A Slack emoji reaction brought to life as", category: "work_safe", difficulty: 2 },
  { text: "The office dog getting promoted to Chief Officer of", category: "work_safe", difficulty: 1 },
  { text: "A futuristic commuter vehicle built to beat rush hour using", category: "work_safe", difficulty: 2 },
  { text: "A dramatic movie poster for our next quarterly sprint:", category: "work_safe", difficulty: 2 },
  { text: "A legendary breakroom snack bar stocked exclusively with", category: "work_safe", difficulty: 1 },
  { text: "A polite robot coworker whose only job is", category: "work_safe", difficulty: 1 },
  { text: "The exact vibe of closing 47 browser tabs after", category: "work_safe", difficulty: 2 },
  { text: "A cozy reading nook hidden in the back of the office for", category: "work_safe", difficulty: 1 },
  { text: "An employee of the month portrait for a cat who", category: "work_safe", difficulty: 1 },
  { text: "A team-building trust fall taking place on", category: "work_safe", difficulty: 2 },
  { text: "A heroic IT specialist rescuing the company from", category: "work_safe", difficulty: 1 },
  { text: "The world's most overengineered espresso machine built for", category: "work_safe", difficulty: 2 },
  { text: "A cheerful welcome swag kit containing", category: "work_safe", difficulty: 1 },
  { text: "What your inbox looks like after returning from vacation:", category: "work_safe", difficulty: 2 },
  { text: "A dramatic ribbon-cutting ceremony celebrating", category: "work_safe", difficulty: 1 },
  { text: "A whimsical startup pitch deck slide illustrating", category: "work_safe", difficulty: 3 },
  { text: "An energetic standup meeting held on top of", category: "work_safe", difficulty: 2 },
  { text: "A peaceful out-of-office auto-reply pictured as", category: "work_safe", difficulty: 2 },
  { text: "The secret guild of coworkers who keep the office running with", category: "work_safe", difficulty: 2 },
  { text: "A retro arcade cabinet installed in the lobby that plays", category: "work_safe", difficulty: 1 },
  { text: "An ultra-cozy snowy cabin retreat where the team is", category: "work_safe", difficulty: 1 },
  { text: "A celebratory parade down the hallway for", category: "work_safe", difficulty: 1 },
  { text: "A delightfully chaotic potluck table featuring", category: "work_safe", difficulty: 1 },
  { text: "A time capsule buried by our team containing", category: "work_safe", difficulty: 2 },

  { text: "Draw someone trying to", category: "action", difficulty: 1 },
  { text: "Show the moment when", category: "action", difficulty: 2 },
  { text: "Capture the scene where", category: "action", difficulty: 2 },
  { text: "Illustrate a person discovering", category: "action", difficulty: 2 },
  { text: "Show an epic battle between", category: "action", difficulty: 3 },
  { text: "A daring rooftop chase involving", category: "action", difficulty: 1 },
  { text: "A heist crew dramatically sneaking past", category: "action", difficulty: 2 },
  { text: "A dramatic photo finish in a race between", category: "action", difficulty: 1 },
  { text: "A heroic leap across a canyon to save", category: "action", difficulty: 1 },
  { text: "A chaotic kitchen cook-off where contestants must", category: "action", difficulty: 2 },
  { text: "A surfer casually riding a massive wave made of", category: "action", difficulty: 1 },
  { text: "An intense dodgeball showdown inside", category: "action", difficulty: 1 },
  { text: "A brave explorer opening a glowing treasure vault full of", category: "action", difficulty: 1 },
  { text: "A skateboarder pulling off an impossible trick over", category: "action", difficulty: 1 },
  { text: "A high-speed getaway on a tandem bicycle escaping", category: "action", difficulty: 2 },
  { text: "A dramatic sword duel taking place on", category: "action", difficulty: 2 },
  { text: "A firefighter heroically rescuing", category: "action", difficulty: 1 },
  { text: "A ninja silently infiltrating a museum to steal", category: "action", difficulty: 2 },
  { text: "A wild rollercoaster plunging straight toward", category: "action", difficulty: 1 },
  { text: "A dramatic cliffhanger where our hero is hanging onto", category: "action", difficulty: 2 },
  { text: "A thrilling go-kart race tearing through", category: "action", difficulty: 1 },
  { text: "A magical wizard duel accidentally turning everything into", category: "action", difficulty: 2 },
  { text: "A tightrope walker crossing a skyscraper gap while", category: "action", difficulty: 2 },
  { text: "A dramatic last-second buzzer-beater scored by", category: "action", difficulty: 1 },
  { text: "A deep-sea diver coming face to face with", category: "action", difficulty: 2 },
  { text: "A frantic bake-off contestant chasing a runaway", category: "action", difficulty: 1 },
  { text: "A dramatic parachute landing right in the middle of", category: "action", difficulty: 2 },
  { text: "A bold mountaineer planting a flag on the summit of", category: "action", difficulty: 2 },
  { text: "A superhero dramatically crashing through a wall to stop", category: "action", difficulty: 1 },
  { text: "A pirate ship boarding action fought entirely with", category: "action", difficulty: 2 },
  { text: "A snowstorm sled race pulled by", category: "action", difficulty: 1 },
  { text: "A spaceship narrowly dodging an asteroid shaped like", category: "action", difficulty: 2 },
  { text: "A dramatic dance-off settling a dispute over", category: "action", difficulty: 1 },
  { text: "A secret agent disarming a comical contraption made of", category: "action", difficulty: 2 },
  { text: "A wild rodeo rider trying to stay on top of", category: "action", difficulty: 1 },
  { text: "An epic final boss encounter inside a giant", category: "action", difficulty: 3 },

  { text: "Design a futuristic", category: "object", difficulty: 1 },
  { text: "Create a magical", category: "object", difficulty: 1 },
  { text: "Invent a useless", category: "object", difficulty: 1 },
  { text: "Draw an impossible", category: "object", difficulty: 2 },
  { text: "Design a tool that helps people", category: "object", difficulty: 2 },
  { text: "Create the ultimate", category: "object", difficulty: 2 },
  { text: "A luxury designer handbag shaped like", category: "object", difficulty: 1 },
  { text: "A cursed antique found at a yard sale:", category: "object", difficulty: 2 },
  { text: "A ridiculously overengineered toaster that also", category: "object", difficulty: 1 },
  { text: "A limited-edition pair of sneakers inspired by", category: "object", difficulty: 1 },
  { text: "A glowing potion bottle labeled", category: "object", difficulty: 1 },
  { text: "A Swiss Army knife with a bizarre attachment for", category: "object", difficulty: 2 },
  { text: "A vending machine in Tokyo that dispenses", category: "object", difficulty: 1 },
  { text: "A board game box from 1994 called", category: "object", difficulty: 2 },
  { text: "A cereal box featuring a questionable mascot for", category: "object", difficulty: 1 },
  { text: "A medieval siege weapon built to launch", category: "object", difficulty: 2 },
  { text: "A cozy lamp sculpted to look like", category: "object", difficulty: 1 },
  { text: "A futuristic wristwatch that tracks", category: "object", difficulty: 2 },
  { text: "A vintage arcade machine dedicated to", category: "object", difficulty: 1 },
  { text: "A ridiculously extravagant birthday cake celebrating", category: "object", difficulty: 1 },
  { text: "A legendary RPG weapon with stats for", category: "object", difficulty: 2 },
  { text: "A novelty teapot crafted in the shape of", category: "object", difficulty: 1 },
  { text: "A suspiciously glowing amulet that grants the power of", category: "object", difficulty: 2 },
  { text: "A retro vinyl record sleeve for the hit album", category: "object", difficulty: 2 },
  { text: "A haunted snow globe trapping", category: "object", difficulty: 2 },
  { text: "A tiny backpack specifically engineered for", category: "object", difficulty: 1 },
  { text: "An ornate golden throne built entirely out of", category: "object", difficulty: 2 },
  { text: "A sleek electric scooter upgraded with", category: "object", difficulty: 1 },
  { text: "A mystery gachapon capsule toy containing", category: "object", difficulty: 1 },
  { text: "A Victorian brass telescope designed to spot", category: "object", difficulty: 3 },
  { text: "A ridiculous multi-story treehouse bed complete with", category: "object", difficulty: 1 },
  { text: "A collector's edition action figure of", category: "object", difficulty: 1 },
  { text: "A magical umbrella that summons", category: "object", difficulty: 1 },
  { text: "A wildly impractical jetpack powered by", category: "object", difficulty: 2 },
  { text: "A fancy ice cream truck modified to serve", category: "object", difficulty: 1 },
  { text: "A museum-grade crown jewel accidentally made from", category: "object", difficulty: 3 },
];

function normalizeCardText(text: string): string {
  return text.trim().toLowerCase();
}

export const seedQuestionCards = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    const user = await ctx.db.get(userId);
    if (!user || user.isAnonymous) {
      throw new Error("Host authentication required");
    }
    return await seedQuestionCardsLogic(ctx);
  },
});

export const seedQuestionCardsInternal = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    return await seedQuestionCardsLogic(ctx);
  },
});

export const syncFunnyCards = internalMutation({
  args: {},
  returns: v.object({
    deactivated: v.number(),
    inserted: v.number(),
  }),
  handler: async (ctx) => {
    const funnyCards = await ctx.db
      .query("questionCards")
      .withIndex("by_category", (q) => q.eq("category", "funny"))
      .collect();

    const retiredTexts = new Set(retiredFunnyCardTexts.map(normalizeCardText));
    let deactivated = 0;
    for (const card of funnyCards) {
      if (card.isActive && retiredTexts.has(normalizeCardText(card.text))) {
        await ctx.db.patch(card._id, { isActive: false });
        deactivated++;
      }
    }

    const inserted = await insertMissingCards(ctx, funnyArtifactCards, funnyCards);
    return { deactivated, inserted };
  },
});

async function insertMissingCards(
  ctx: { db: DatabaseWriter },
  cards: ReadonlyArray<QuestionCardSeed>,
  existingCards: ReadonlyArray<{ readonly text: string }>
): Promise<number> {
  const existingTexts = new Set<string>(
    existingCards.map((card) => normalizeCardText(card.text))
  );

  let insertedCount = 0;
  for (const card of cards) {
    const normalized = normalizeCardText(card.text);
    if (existingTexts.has(normalized)) {
      continue;
    }
    existingTexts.add(normalized);
    await ctx.db.insert("questionCards", {
      text: card.text,
      category: card.category,
      difficulty: card.difficulty,
      isActive: true,
    });
    insertedCount++;
  }
  return insertedCount;
}

async function seedQuestionCardsLogic(ctx: { db: DatabaseWriter }) {
  const existingCards = await ctx.db.query("questionCards").collect();
  const insertedCount = await insertMissingCards(ctx, questionCardData, existingCards);

  const categories = Array.from(new Set(questionCardData.map((c) => c.category)));
  console.log(
    `Question cards seed complete: ${insertedCount} inserted, ${existingCards.length + insertedCount} total across ${categories.join(", ")}`
  );

  return null;
}
