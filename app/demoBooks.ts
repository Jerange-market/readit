export type DemoBook = {
  id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  cover_url: string | null;
  rating_avg: number;
  rating_count: number;
  like_count: number;
  tts_allowed: boolean;
  section: string | null;
  demo: true;
  cover_gradient: string;
};

type DemoBookSeed = [id: string, title: string, author: string, description: string];

const demoBookSeeds: Record<string, DemoBookSeed[]> = {
  novels: [
    ["sample-ember-atlas", "The Ember Atlas", "Mira North", "A cartographer follows a trail of strange lights across a changing land."],
    ["sample-echoes-snow", "Echoes in the Snow", "Julian Marrow", "A quiet mystery unfolds in a mountain town after the first winter storm."],
    ["sample-garden-time", "A Garden Beyond Time", "Imani Frost", "Two strangers find a greenhouse where every plant remembers a story."],
    ["sample-inner-sky", "Maps of the Inner Sky", "Niko Vale", "Short reflections on creativity, memory, and the places we call home."],
    ["sample-clockwork-orchard", "The Clockwork Orchard", "Mara Linden", "A young inventor discovers an old orchard that runs on impossible machinery."],
    ["sample-glass-compass", "The Glass Compass", "Talia Wren", "A young navigator finds a compass that points toward the one thing its owner has lost."],
    ["sample-lantern-house", "The Lantern House", "Owen Bell", "Every night, one window lights up in a house that has stood empty for decades."],
    ["sample-river-of-maps", "The River of Maps", "Amara Ellis", "A folded map changes each morning, revealing a river no one else can see."],
    ["sample-wildflower-season", "A Season of Wildflowers", "Cleo Hart", "Two siblings return to their childhood village to restore its forgotten garden."],
    ["sample-quiet-mountain", "The Quiet Mountain", "Elias Rowan", "A solitary caretaker discovers messages tucked into the mountain's old trail markers."],
    ["sample-paper-moons", "Paper Moons", "Sofia Vale", "A bookbinder and a stargazer trade stories beneath a sky full of imagined planets."],
    ["sample-last-postcard", "The Last Postcard", "Theo March", "A postcard arrives each year from a town that disappeared from every map."],
    ["sample-winter-orchard", "The Winter Orchard", "Nell Avery", "An unexpected inheritance brings a practical botanist to a snowy family estate."],
    ["sample-hollow-station", "The Hollow Station", "Rafi Cole", "A late train stops at a station that is missing from the timetable and the tracks."],
    ["sample-ink-and-ivy", "Ink and Ivy", "June Mercer", "A shy novelist finds that the ivy outside her window grows toward unwritten pages."],
    ["sample-silver-tide", "The Silver Tide", "Micah Shore", "A coastal village gathers each spring to solve the mystery of a luminous tide pool."],
    ["sample-borrowed-hours", "Borrowed Hours", "Anika Bell", "A clockmaker gives a stranger one extra hour and changes both of their lives."],
    ["sample-blue-door", "The Blue Door at Number Nine", "Robin Hayes", "Behind an ordinary blue door, a city apartment opens onto a different decade."],
    ["sample-small-constellations", "Small Constellations", "Lena Rivers", "A new teacher helps a close-knit neighborhood reconnect through evening stories."],
    ["sample-map-of-morning", "A Map of Morning", "Samira Wells", "A long walk home becomes a gentle journey through memory and forgiveness."],
  ],
  entertainment: [
    ["sample-blue-harbor", "Letters from Blue Harbor", "Callum Reed", "A collection of letters about friendship, distance, and starting again."],
    ["sample-midnight-radio", "Midnight Radio Club", "Parker Wynn", "Three friends revive a tiny radio station and discover a city of night owls."],
    ["sample-summer-rewind", "Summer Rewind", "Ruby Lane", "A neighborhood film club brings old friends together for one last summer."],
    ["sample-stage-left", "Stage Left", "Devon Price", "A backstage mix-up turns a small community play into a very big adventure."],
    ["sample-soundtrack-city", "The Soundtrack City", "Keira James", "A street musician follows a melody through the stories of her busy city."],
    ["sample-last-show", "The Last Show at the Rialto", "Miles Bennett", "The staff of a beloved old cinema plan one unforgettable closing night."],
    ["sample-comet-cafe", "The Comet Cafe", "Asha Brooks", "A late-night cafe becomes the unlikely meeting point for aspiring performers."],
    ["sample-dancing-in-rain", "Dancing in the Rain Room", "Luca Moore", "A dance class in a converted warehouse helps its members find their rhythm."],
    ["sample-camera-one", "Camera One", "Harper Stone", "A film crew loses its leading actor and finds a more surprising story instead."],
    ["sample-melody-market", "Melody at the Market", "Nia Fletcher", "A weekend market comes alive when its vendors form an impromptu music group."],
    ["sample-posters-on-wall", "Posters on the Wall", "Felix Carter", "A box of concert posters sends a graphic designer through decades of music."],
    ["sample-dress-rehearsal", "Dress Rehearsal", "Zara Flynn", "One chaotic rehearsal tests a cast's patience, teamwork, and sense of humor."],
    ["sample-greenroom", "The Green Room Promise", "Evan Brooks", "Two actors make a pact to support each other's dreams before opening night."],
    ["sample-neon-courtyard", "Neon in the Courtyard", "Maya Cruz", "An outdoor movie series gives apartment neighbors a reason to become friends."],
    ["sample-song-for-station", "A Song for Station Street", "Noah Grant", "A songwriter collects the sounds of a train station for a new album."],
    ["sample-every-seat", "Every Seat Tells a Story", "Tess Harper", "A theater usher imagines the lives of the people who return every week."],
    ["sample-weekend-encore", "Weekend Encore", "Andre Miles", "A retired band agrees to one more performance at their old neighborhood hall."],
    ["sample-costume-box", "The Costume Box", "Daisy King", "A box of stage costumes inspires a young designer to create a show of her own."],
    ["sample-starlight-screening", "Starlight Screening", "Jordan Wells", "A rooftop film screening becomes a celebration of the whole block."],
    ["sample-mic-check", "Mic Check at Dawn", "Laila Ford", "A morning podcast team finds unexpected stories before the city wakes up."],
  ],
  education: [
    ["sample-quiet-algorithm", "The Quiet Algorithm", "Rhea Sol", "An approachable introduction to patterns, logic, and everyday computing."],
    ["sample-small-wonders", "Small Wonders of Physics", "Sela Wynn", "Simple explanations of the forces and discoveries that shape our world."],
    ["sample-curious-chemist", "The Curious Chemist", "Tariq Evans", "Kitchen-safe experiments explain how everyday materials transform and react."],
    ["sample-number-garden", "The Number Garden", "Priya Nair", "A visual guide to fractions, patterns, and the mathematics hiding in nature."],
    ["sample-living-fieldbook", "The Living Fieldbook", "Emery Blake", "Learn to observe local plants, insects, and habitats with a scientist's care."],
    ["sample-sky-watchers", "Sky Watchers", "Mina Patel", "A beginner's guide to the moon, planets, and constellations visible from home."],
    ["sample-stories-of-language", "Stories of Language", "Daniel Okafor", "Explore how words change, travel, and connect people across generations."],
    ["sample-history-in-objects", "History in Everyday Objects", "Lydia Chen", "Small household objects reveal the inventions and ideas that shaped daily life."],
    ["sample-energy-around-us", "Energy All Around Us", "Mateo Silva", "Follow energy from sunlight to food, motion, electricity, and heat."],
    ["sample-water-cycle", "The Little Water Cycle Book", "Grace Morgan", "Trace a drop of water through clouds, rivers, soil, and living things."],
    ["sample-map-skills", "Maps, Scales, and Places", "Avery Brooks", "Build practical map-reading skills and understand how maps represent our world."],
    ["sample-robotics-first", "Robotics: A First Workshop", "Iris Johnson", "An introduction to sensors, simple machines, and designing helpful robots."],
    ["sample-eco-neighborhood", "The Eco-Neighborhood Guide", "Malik Thompson", "Study local ecosystems and find practical ways communities can protect them."],
    ["sample-light-lab", "The Light Lab", "Eva Laurent", "Hands-on observations introduce reflection, color, shadows, and lenses."],
    ["sample-creative-writing", "A Notebook for New Writers", "Theo Martin", "Short exercises help learners shape characters, scenes, and clear sentences."],
    ["sample-data-detectives", "Data Detectives", "Nora Kim", "Learn to collect, organize, and question data before drawing conclusions."],
    ["sample-body-basics", "How Our Bodies Move", "Isaac Green", "A friendly introduction to bones, muscles, balance, and healthy movement."],
    ["sample-build-bridge", "Build a Better Bridge", "Fatima Ali", "Explore forces and structures by sketching and testing simple bridge designs."],
    ["sample-world-foodways", "World Foodways", "Leah Rivera", "Discover geography, climate, and culture through the stories of everyday meals."],
    ["sample-ocean-notes", "Ocean Notes for Beginners", "Caleb Wright", "Meet coastal habitats and learn how oceans influence life and weather."],
  ],
};

const coverGradients = [
  "linear-gradient(145deg, #f3a24e, #8b3e31 56%, #271e3e)",
  "linear-gradient(145deg, #d6e5ec, #5b7a91 55%, #27394f)",
  "linear-gradient(145deg, #9bd4c8, #337a83 58%, #1d4055)",
  "linear-gradient(145deg, #9dbd75, #406b52 55%, #293849)",
  "linear-gradient(145deg, #7ec5d1, #276b8a 55%, #24375b)",
  "linear-gradient(145deg, #bda7df, #65518c 55%, #30294e)",
  "linear-gradient(145deg, #f2c65f, #d27138 58%, #703c50)",
  "linear-gradient(145deg, #e1a97b, #9b5b4f 55%, #394c50)",
];

export const demoBooks: DemoBook[] = Object.entries(demoBookSeeds).flatMap(([section, seeds]) =>
  seeds.map(([id, title, author, description], index) => ({
    id,
    title,
    author_display: author,
    description,
    cover_url: null,
    rating_avg: Number((4.1 + ((index * 7) % 9) / 10).toFixed(1)),
    rating_count: 38 + ((index * 17) % 120),
    like_count: 24 + ((index * 23) % 140),
    tts_allowed: true,
    section,
    demo: true as const,
    cover_gradient: coverGradients[index % coverGradients.length],
  }))
);
