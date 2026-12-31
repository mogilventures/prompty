export const FUNNY_ADJECTIVES: ReadonlyArray<string> = [
  "Unhinged",
  "Chaotic",
  "Disco",
  "Tactical",
  "Sassy",
  "Turbo",
  "Cosmic",
  "Velvet",
  "Spicy",
  "Rogue",
  "Dramatic",
  "Glitter",
  "Sneaky",
  "Jazzy",
  "Bouncy",
  "Ferocious",
  "Wobbly",
  "Crispy",
  "Fancy",
  "Mighty",
  "Sleepy",
  "Electric",
  "Wild",
  "Funky",
];

export const FUNNY_ANIMALS: ReadonlyArray<string> = [
  "Otter",
  "Capybara",
  "Raccoon",
  "Pigeon",
  "Alpaca",
  "Flamingo",
  "Goose",
  "Ferret",
  "Hamster",
  "Penguin",
  "Possum",
  "Walrus",
  "Narwhal",
  "Badger",
  "Llama",
  "Gecko",
  "Duck",
  "Goblin",
  "Noodle",
  "Toast",
  "Marmot",
  "Quokka",
  "Wombat",
  "Puffin",
];

const MAX_NICKNAME_LENGTH = 24;

export function generateFunnyName(
  exclude?: string,
  random: () => number = Math.random
): string {
  const normalizedExclude = exclude?.trim().toLowerCase();

  for (let attempt = 0; attempt < 16; attempt++) {
    const adjIndex = Math.floor(random() * FUNNY_ADJECTIVES.length) % FUNNY_ADJECTIVES.length;
    const animalIndex = Math.floor(random() * FUNNY_ANIMALS.length) % FUNNY_ANIMALS.length;
    const candidate = `${FUNNY_ADJECTIVES[adjIndex]} ${FUNNY_ANIMALS[animalIndex]}`;

    if (
      candidate.length <= MAX_NICKNAME_LENGTH &&
      candidate.toLowerCase() !== normalizedExclude
    ) {
      return candidate;
    }
  }

  for (const adj of FUNNY_ADJECTIVES) {
    for (const animal of FUNNY_ANIMALS) {
      const candidate = `${adj} ${animal}`;
      if (
        candidate.length <= MAX_NICKNAME_LENGTH &&
        candidate.toLowerCase() !== normalizedExclude
      ) {
        return candidate;
      }
    }
  }

  return "Disco Raccoon";
}
